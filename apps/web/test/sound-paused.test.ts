// Sound held up by the device (P5-09): iPadOS interrupts the AudioContext for Siri, a call or the
// screen lock, or suspends it. The practice screen says so, drops the sounds nobody would hear, and
// in the iPad app a MIDI key brings sound back. A fake AudioContext stands in for the browser's.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Instrument } from '../src/audio/instrument';

class FakeContext extends EventTarget {
  static last: FakeContext | null = null;
  state = 'suspended';
  currentTime = 0;
  constructor() {
    super();
    FakeContext.last = this;
  }
  resume(): Promise<void> {
    this.set('running');
    return Promise.resolve();
  }
  set(state: string): void {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

beforeAll(() => {
  vi.stubGlobal('window', {
    AudioContext: FakeContext,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  });
});
afterAll(() => vi.unstubAllGlobals());

async function fresh() {
  vi.resetModules();
  return import('../src/audio/context');
}

describe('soundPaused', () => {
  it('is false before sound ever started: a locked context is not a paused one', async () => {
    const audio = await fresh();
    expect(audio.soundPaused()).toBe(false);
    FakeContext.last = null;
    const unlock = audio.unlockAudio();
    // Created but not yet running (Safari before the tap resolves).
    expect(audio.soundPaused()).toBe(false);
    await unlock;
    expect(audio.soundPaused()).toBe(false);
  });

  it('is true while a context that ran is interrupted or suspended, and false once it runs', async () => {
    const audio = await fresh();
    await audio.unlockAudio();
    const ctx = FakeContext.last as FakeContext;
    ctx.set('interrupted');
    expect(audio.soundPaused()).toBe(true);
    ctx.set('suspended');
    expect(audio.soundPaused()).toBe(true);
    ctx.set('running');
    expect(audio.soundPaused()).toBe(false);
  });

  it('tells listeners when the context changes state, until they unsubscribe', async () => {
    const audio = await fresh();
    const heard: boolean[] = [];
    // Subscribed before the context exists: the practice screen mounts before the first tap.
    const off = audio.onSoundChange(() => heard.push(audio.soundPaused()));
    await audio.unlockAudio();
    const ctx = FakeContext.last as FakeContext;
    ctx.set('interrupted');
    ctx.set('running');
    off();
    ctx.set('interrupted');
    expect(heard.slice(-2)).toEqual([true, false]);
    expect(heard).not.toContain(undefined);
    expect(heard.filter((p) => p)).toHaveLength(1);
  });
});

describe('the tap that brings sound back', () => {
  it('is heard: notes go through while a resume is on its way, and are dropped once it failed', async () => {
    const audio = await fresh();
    await audio.unlockAudio();
    const ctx = FakeContext.last as FakeContext;
    ctx.set('interrupted');
    const played: number[] = [];
    const device = audio.whileSoundRuns({
      volume: 1,
      noteOn: (pitch) => {
        played.push(pitch);
        return { stop: () => {} };
      },
      play: (pitch) => {
        played.push(pitch);
        return { stop: () => {} };
      },
      click: () => {},
    } as Instrument);
    // A resume the device holds back for a moment (iPadOS ends the interruption on its own time).
    let release = () => {};
    ctx.resume = () =>
      new Promise<void>((resolve) => {
        release = () => {
          ctx.set('running');
          resolve();
        };
      });
    const unlock = audio.unlockAudio(); // the capture-phase tap handler
    device.play(60, ctx.currentTime, 0.5, 90); // the key the same tap pressed
    release();
    await unlock;
    expect(played).toEqual([60]);

    // A resume that fails (still in a call): what is tapped after it is not queued up.
    ctx.set('interrupted');
    ctx.resume = () => Promise.reject(new Error('interrupted'));
    await audio.unlockAudio().catch(() => {});
    device.play(62, ctx.currentTime, 0.5, 90);
    expect(played).toEqual([60]);
  });
});

describe('whileSoundRuns', () => {
  function recorder() {
    const calls: string[] = [];
    const inner: Instrument = {
      volume: 0.7,
      noteOn: (p) => {
        calls.push(`on ${p}`);
        return { stop: () => calls.push(`off ${p}`) };
      },
      play: (p) => {
        calls.push(`play ${p}`);
        return { stop: () => {} };
      },
      click: () => void calls.push('click'),
      silence: () => void calls.push('silence'),
    };
    return { calls, inner };
  }

  it('hands nothing to the device while its sound is held up, and everything once it runs', async () => {
    const audio = await fresh();
    await audio.unlockAudio();
    const ctx = FakeContext.last as FakeContext;
    const { calls, inner } = recorder();
    const device = audio.whileSoundRuns(inner);
    expect(device.volume).toBe(0.7);
    ctx.set('interrupted');
    device.noteOn(60, 90, 0).stop();
    device.play(62, 0, 0.5);
    device.click(0);
    expect(calls).toEqual([]);
    // Stopping everything still reaches the device.
    device.silence?.();
    expect(calls).toEqual(['silence']);
    ctx.set('running');
    device.play(64, 0, 0.5);
    device.click(0);
    expect(calls).toEqual(['silence', 'play 64', 'click']);
  });
});

describe('midiKeyMayResumeSound', () => {
  it('lets a key resume sound in the iPad app, and in a browser only once the page was used', async () => {
    vi.resetModules();
    const { midiKeyMayResumeSound } = await import('../src/input/midi-input');
    expect(midiKeyMayResumeSound({ native: true, webMidi: false, hasBeenActive: false })).toBe(
      true,
    );
    expect(midiKeyMayResumeSound({ native: false, webMidi: true, hasBeenActive: true })).toBe(true);
    expect(midiKeyMayResumeSound({ native: false, webMidi: true, hasBeenActive: false })).toBe(
      false,
    );
    // Safari, iPad Safari: no MIDI at all, so no key could ask.
    expect(midiKeyMayResumeSound({ native: false, webMidi: false, hasBeenActive: true })).toBe(
      false,
    );
  });
});
