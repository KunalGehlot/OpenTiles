// What an iPadOS audio interruption (Siri, a call, the screen lock) or a short audio dropout does
// to a practice session. The session runs on the app's real practice clock (`now()` from
// audio/context.ts) over a fake AudioContext whose state and currentTime the test controls, and a
// fake page clock (performance.now). Songs are generated here (CC0).
import type { Song, SongNote } from '@opentiles/song-model';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PianoSynth } from '../src/audio/synth';

/** Four bars of 4/4 at 120 bpm (0.5 s a beat), one quarter note per beat, C D E F repeating. */
function scale(bars = 8): Song {
  const notes: SongNote[] = Array.from({ length: bars * 4 }, (_, i) => ({
    id: `n${i}`,
    pitch: [60, 62, 64, 65][i % 4] as number,
    startBeat: i,
    durationBeats: 1,
    hand: 'right',
    staff: 1,
    voice: 1,
    part: 0,
    measureIndex: Math.floor(i / 4),
    sourceRefs: [],
  }));
  return {
    title: 'Scale',
    format: 'musicxml',
    notes,
    measures: Array.from({ length: bars }, (_, i) => ({
      index: i,
      number: String(i + 1),
      sourceIndex: i,
      startBeat: i * 4,
      lengthBeats: 4,
    })),
    tempos: [{ beat: 0, bpm: 120 }],
    timeSignatures: [{ beat: 0, numerator: 4, denominator: 4 }],
    keySignatures: [],
    parts: [{ name: 'Piano' }],
    lengthBeats: bars * 4,
    warnings: [],
  };
}

/** Stands in for the browser's AudioContext: the test sets `state` and moves `currentTime`. */
class FakeContext {
  static last: FakeContext | null = null;
  state = 'running';
  currentTime = 1;
  constructor() {
    FakeContext.last = this;
  }
  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }
}

let perfMs = 1_000_000;

beforeAll(() => {
  vi.stubGlobal('window', {
    AudioContext: FakeContext,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  });
  vi.spyOn(performance, 'now').mockImplementation(() => perfMs);
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

interface Sound {
  kind: 'note' | 'click';
  when: number;
  /** The context's clock and state when the sound was handed over. */
  at: number;
  state: string;
}

async function rig(song = scale()) {
  // A fresh audio module each time: it keeps the one shared context.
  vi.resetModules();
  const audio = await import('../src/audio/context');
  const { PracticeSession } = await import('../src/views/session');
  await audio.unlockAudio();
  const ctx = FakeContext.last as FakeContext;
  const sounds: Sound[] = [];
  const log = (kind: Sound['kind'], when: number) =>
    sounds.push({ kind, when, at: ctx.currentTime, state: ctx.state });
  const synth: PianoSynth = {
    volume: 1,
    noteOn: (_p, _v, when) => {
      log('note', when ?? ctx.currentTime);
      return { stop: () => {} };
    },
    play: (_p, when) => {
      log('note', when);
      return { stop: () => {} };
    },
    click: (when) => log('click', when),
  };
  // Wired as the practice screen wires it: the device's sound is held back while it is held up.
  const device = audio.whileSoundRuns(synth);
  const session = new PracticeSession(song, audio.now, device);
  session.midiEcho = device;
  session.soundHeld = audio.soundPaused;
  session.setClickOutput((when) => log('click', when));
  /** `seconds` of 60 Hz frames; the audio clock moves with the page's only if `audio`. */
  const run = (seconds: number, audio = true) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      perfMs += 1000 / 60;
      if (audio) ctx.currentTime += 1 / 60;
      session.frame();
    }
  };
  const press = (pitch: number, source: 'touch' | 'midi' = 'touch') =>
    session.input({ pitch, time: audio.now(), confidence: 1, source });
  const release = (pitch: number) => session.release(pitch, audio.now());
  return { ctx, session, run, press, release, sounds, now: audio.now };
}

/** What the keyboard would still show for `pitch` at time `t` (renderer.ts reads exactly these). */
function lit(session: Awaited<ReturnType<typeof rig>>['session'], pitch: number, t: number) {
  const hold = session.holds.get(pitch);
  const strike = session.strikes.get(pitch);
  return {
    flash: session.flashes.some((f) => f.pitch === pitch && f.until > t),
    key: session.keys.has(pitch),
    // drawStrike: dipped while (t - at) / 0.16 < 1.
    dipped: strike !== undefined && t - strike < 0.16,
    // drawHold: fades over 0.4 s after the key comes up.
    hold: hold !== undefined && (hold.end === undefined || t - hold.end < 0.4),
  };
}
const dark = { flash: false, key: false, dipped: false, hold: false };

describe('an audio interruption during listen or play-along', () => {
  it('pauses a play-along run with the sound and carries on after a 3 s interruption', async () => {
    const r = await rig();
    r.session.setMode('play-along');
    r.session.start();
    r.run(3);
    expect(r.session.status().playing).toBe(true);
    r.ctx.state = 'interrupted';
    r.run(3, false);
    r.ctx.state = 'running';
    r.run(0.5);
    expect(r.session.status().playing).toBe(true);
  });

  it('scores no misses while the audio is not running', async () => {
    const r = await rig();
    r.session.setMode('play-along');
    r.session.start();
    r.run(3);
    const before = r.session.status().live.missed;
    r.ctx.state = 'interrupted';
    r.run(3, false);
    expect(r.session.status().live.missed).toBe(before);
  });

  it('keeps playing a run started by Play after an interruption, before currentTime ticks', async () => {
    const r = await rig();
    r.run(1);
    r.ctx.state = 'suspended';
    r.run(10, false);
    // Play: resume() has resolved, but no render quantum has passed yet.
    r.ctx.state = 'running';
    r.session.setMode('play-along');
    r.session.start();
    expect(r.session.status().playing).toBe(true);
    r.run(0.5);
    expect(r.session.status().playing).toBe(true);
  });

  for (const ms of [300, 500, 800]) {
    it(`rides through a ${ms} ms audio dropout with the state still running`, async () => {
      const r = await rig();
      r.session.setMode('play-along');
      r.session.start();
      r.run(3);
      r.run(ms / 1000, false);
      r.run(0.5);
      expect(r.session.status().playing).toBe(true);
    });
  }
});

describe('sound while the audio is interrupted', () => {
  it('hands no key sound, echo or wait-mode click to this device while its sound is held up', async () => {
    const r = await rig();
    r.session.setMetronome(true);
    r.run(1);
    r.ctx.state = 'interrupted';
    r.run(5, false);
    r.sounds.length = 0;
    r.press(60);
    r.press(62, 'midi');
    r.run(1, false);
    r.ctx.state = 'suspended';
    r.press(64);
    r.run(1, false);
    // Nobody hears them, and queued they would all sound at once when the sound comes back.
    expect(r.sounds).toEqual([]);
    // The notes are still judged.
    expect(r.session.wait.index).toBe(3);
  });

  it('hands no metronome or count-in click over for a run started while sound is held up', async () => {
    const r = await rig();
    r.run(1);
    r.ctx.state = 'interrupted';
    r.run(1, false);
    r.sounds.length = 0;
    r.session.setMetronome(true);
    r.session.setMode('play-along');
    r.session.start();
    r.run(1, false);
    expect(r.sounds.filter((s) => s.kind === 'click')).toEqual([]);
  });

  it('goes on from the moment sound comes back, with nothing kept from the silence', async () => {
    const r = await rig();
    r.session.setMetronome(true);
    r.run(1);
    r.ctx.state = 'interrupted';
    r.run(5, false);
    r.press(60);
    r.run(1, false);
    r.sounds.length = 0;
    r.ctx.state = 'running';
    const back = r.ctx.currentTime;
    r.run(1);
    r.press(62);
    expect(r.sounds.length).toBeGreaterThan(0);
    // Each sound is due now, or a click within the usual 0.3 s it is scheduled ahead.
    for (const s of r.sounds) expect(s.when - s.at).toBeGreaterThanOrEqual(-0.05);
    for (const s of r.sounds)
      expect(s.when - s.at).toBeLessThanOrEqual(s.kind === 'click' ? 0.31 : 0.05);
    // The steady click starts afresh: at 120 bpm no more than one in its first quarter second.
    expect(r.sounds.filter((s) => s.kind === 'click' && s.when < back + 0.25).length).toBeLessThan(
      2,
    );
  });
});

describe('key glows while the audio clock stands still', () => {
  for (const how of ['interrupted', 'stalled'] as const) {
    it(`clears a drill key's glow, flash, dip and hold within a second (${how})`, async () => {
      const r = await rig(scale(1));
      r.run(1);
      if (how === 'interrupted') r.ctx.state = 'interrupted';
      r.press(60); // right
      r.press(63); // wrong
      expect(lit(r.session, 60, r.now()).flash).toBe(true);
      r.run(0.1, false);
      r.release(60);
      r.release(63);
      r.run(1, false);
      const t = r.now();
      expect(lit(r.session, 60, t)).toEqual(dark);
      expect(lit(r.session, 63, t)).toEqual(dark);
    });
  }

  it("clears a play-along key's glow within a second of release while interrupted", async () => {
    const r = await rig();
    r.session.setMode('play-along');
    r.session.start();
    r.run(2);
    r.ctx.state = 'interrupted';
    r.press(61);
    r.run(0.1, false);
    r.release(61);
    r.run(1, false);
    expect(lit(r.session, 61, r.now())).toEqual(dark);
  });

  it('goes round a wait-mode loop again while the audio clock is frozen', async () => {
    const r = await rig(scale(2));
    r.session.setLoop({ fromMeasure: 0, toMeasure: 0 });
    r.run(1);
    r.ctx.state = 'interrupted';
    for (const p of [60, 62, 64, 65]) {
      r.press(p);
      r.run(0.1, false);
      r.release(p);
    }
    r.run(1, false); // past the pause between runs
    r.press(60);
    expect(r.session.wait.index).toBe(1);
  });

  it('does not judge a play-along hold long for a dropout the run waited through', async () => {
    const r = await rig();
    r.session.setMode('play-along');
    r.session.start();
    r.run(2.5); // the lead-in, then beats 0 and 1: E4 (beat 2) is due now
    r.press(64);
    r.run(0.8, false); // a route change stalls the audio clock, state still running
    r.run(0.4);
    r.release(64);
    r.run(0.2);
    expect(r.session.holdStats.long).toBe(0);
    expect(r.session.holdStats.good).toBe(1);
  });

  it('judges a hold by how long the key was down, even while the audio clock is frozen', async () => {
    const r = await rig(scale(1));
    r.run(1);
    r.ctx.state = 'interrupted';
    r.press(60);
    r.run(0.5, false); // a quarter note at 120 bpm
    r.release(60);
    expect(r.session.holdStats).toEqual({ good: 1, short: 0, long: 0 });
  });
});
