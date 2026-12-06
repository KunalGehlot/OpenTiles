// Keys whose note-off can never arrive (P5-09): a MIDI keyboard unplugged, switched off or swapped
// with a key down. The keys of that keyboard go dark, and only those: keys held on the screen, on
// the computer or on a second keyboard still connected stay down. Web MIDI is faked with
// EventTarget-based ports, CoreMIDI with a fake plugin, the practice clock with a fixed time.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CoreMidiPlugin } from '@opentiles/capacitor-core-midi';
import type { InputSource } from '@opentiles/practice';
import type { Song, SongNote } from '@opentiles/song-model';
import type { PianoSynth } from '../src/audio/synth';

const clocks = vi.hoisted(() => ({ audio: 20 }));
vi.mock('../src/audio/context', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/audio/context')>()),
  now: () => clocks.audio,
}));

class FakeInput extends EventTarget {
  state: 'connected' | 'disconnected' = 'connected';
  connection = 'closed';
  constructor(
    readonly id: string,
    readonly name: string,
  ) {
    super();
  }
  open = async () => {
    this.connection = 'open';
    return this;
  };
  private send(bytes: number[]) {
    this.dispatchEvent(Object.assign(new Event('midimessage'), { data: new Uint8Array(bytes) }));
  }
  press(pitch: number) {
    this.send([0x90, pitch, 100]);
  }
  lift(pitch: number) {
    this.send([0x80, pitch, 0]);
  }
}

class FakeOutput {
  state: 'connected' | 'disconnected' = 'connected';
  constructor(
    readonly id: string,
    readonly name: string,
  ) {}
  send = () => {};
}

class FakeAccess extends EventTarget {
  readonly inputs = new Map<string, FakeInput>();
  readonly outputs = new Map<string, FakeOutput>();
  constructor(...ports: (FakeInput | FakeOutput)[]) {
    super();
    for (const p of ports) {
      if (p instanceof FakeInput) this.inputs.set(p.id, p);
      else this.outputs.set(p.id, p);
    }
  }
  /** Chrome and Firefox may keep an unplugged port listed, only marked disconnected. */
  unplug(...ports: (FakeInput | FakeOutput)[]) {
    for (const p of ports) p.state = 'disconnected';
    this.dispatchEvent(new Event('statechange'));
  }
}

async function load() {
  vi.resetModules();
  return import('../src/input/midi-input');
}

describe('an unplugged Web MIDI keyboard', () => {
  let left: FakeInput;
  let right: FakeInput;
  let out: FakeOutput;
  let access: FakeAccess;

  beforeEach(() => {
    // Two keyboards of the same model: the same name, different ports.
    left = new FakeInput('in-1', 'Digital Piano');
    right = new FakeInput('in-2', 'Digital Piano');
    out = new FakeOutput('out-1', 'Digital Piano');
    access = new FakeAccess(left, right, out);
    vi.stubGlobal('navigator', { requestMIDIAccess: vi.fn(async () => access) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('leaves the device lists when the browser keeps it listed as disconnected', async () => {
    const { MidiInput } = await load();
    const input = new MidiInput();
    const seen: string[][] = [];
    input.onDevicesChanged = (names) => seen.push(names);
    await input.start();
    expect(input.deviceNames).toEqual(['Digital Piano', 'Digital Piano']);
    access.unplug(left, out);
    expect(input.deviceNames).toEqual(['Digital Piano']);
    expect(seen.at(-1)).toEqual(['Digital Piano']);
    expect(input.outputNames).toEqual([]);
    expect(input.output()).toBeNull();
  });

  it('lets go of the keys held on it, and only those, though both keyboards share a name', async () => {
    const { MidiInput } = await load();
    const input = new MidiInput();
    const lost: [number[], number][] = [];
    const released: number[] = [];
    input.onRelease = (pitch) => released.push(pitch);
    input.onKeysLost = (pitches, time) => lost.push([pitches, time]);
    await input.start();
    left.press(60);
    left.press(64);
    left.lift(64);
    right.press(67);
    access.unplug(left);
    expect(lost).toEqual([[[60], 20]]);
    // A key let go before the unplug is not let go again; the other keyboard's key stays down.
    expect(released).toEqual([64]);
    // Unplugged twice (another statechange) loses nothing more.
    access.dispatchEvent(new Event('statechange'));
    expect(lost).toHaveLength(1);
  });

  it('lets go of its keys through onRelease when nobody listens for lost keys', async () => {
    const { MidiInput } = await load();
    const input = new MidiInput();
    const released: [number, number][] = [];
    input.onRelease = (pitch, time) => released.push([pitch, time]);
    await input.start();
    left.press(62);
    access.unplug(left);
    expect(released).toEqual([[62, 20]]);
  });
});

type Listener = (payload: unknown) => void;

function fakeShell() {
  const listeners = new Map<string, Set<Listener>>();
  let sources = [
    { id: 7, name: 'Digital Piano' },
    { id: 9, name: 'Bluetooth MIDI' },
  ];
  const plugin = {
    listDestinations: async () => ({ destinations: [] }),
    start: async () => ({ sources }),
    stop: async () => {},
    getTime: async () => ({ time: 5000 }),
    addListener: async (eventName: string, listener: Listener) => {
      const set = listeners.get(eventName) ?? new Set<Listener>();
      listeners.set(eventName, set);
      set.add(listener);
      return { remove: async () => void set.delete(listener) };
    },
  };
  const emit = (eventName: string, payload: unknown) =>
    listeners.get(eventName)?.forEach((l) => l(payload));
  const setSources = (next: typeof sources) => {
    sources = next;
    emit('devicesChanged', { sources: next });
  };
  return { plugin, emit, setSources };
}

describe('an unplugged keyboard in the iPad app (CoreMIDI)', () => {
  it('lets go of the keys held when a source goes away', async () => {
    const { NativeMidiInput } = await import('../src/input/native-midi-input');
    const shell = fakeShell();
    const input = new NativeMidiInput(
      async () => ({ CoreMidi: shell.plugin as unknown as CoreMidiPlugin }),
      () => 0,
      () => clocks.audio,
    );
    const lost: number[][] = [];
    input.onKeysLost = (pitches) => lost.push(pitches);
    await input.start();
    shell.emit('noteOn', { pitch: 60, velocity: 80, time: 5000 });
    shell.emit('noteOn', { pitch: 62, velocity: 80, time: 5000 });
    shell.emit('noteOff', { pitch: 62, velocity: 0, time: 5000 });
    // A keyboard that comes along takes nothing away.
    shell.setSources([
      { id: 7, name: 'Digital Piano' },
      { id: 9, name: 'Bluetooth MIDI' },
      { id: 11, name: 'Pads' },
    ]);
    expect(lost).toEqual([]);
    // CoreMIDI notes carry no source, so every key still down on this input goes.
    shell.setSources([{ id: 7, name: 'Digital Piano' }]);
    expect(lost).toEqual([[60]]);
  });
});

/** One bar of 4/4, C D E F (CC0). */
function bar(): Song {
  const notes: SongNote[] = [60, 62, 64, 65].map((pitch, i) => ({
    id: `n${i}`,
    pitch,
    startBeat: i,
    durationBeats: 1,
    hand: 'right',
    staff: 1,
    voice: 1,
    part: 0,
    measureIndex: 0,
    sourceRefs: [],
  }));
  return {
    title: 'Bar',
    format: 'musicxml',
    notes,
    measures: [{ index: 0, number: '1', sourceIndex: 0, startBeat: 0, lengthBeats: 4 }],
    tempos: [{ beat: 0, bpm: 120 }],
    timeSignatures: [{ beat: 0, numerator: 4, denominator: 4 }],
    keySignatures: [],
    parts: [{ name: 'Piano' }],
    lengthBeats: 4,
    warnings: [],
  };
}

describe('PracticeSession.releaseFrom', () => {
  async function session() {
    const { PracticeSession } = await import('../src/views/session');
    const clock = { t: 1 };
    const stopped: number[] = [];
    const echo: PianoSynth = {
      volume: 1,
      noteOn: (pitch) => ({ stop: () => void stopped.push(pitch) }),
      play: () => ({ stop: () => {} }),
      click: () => {},
    };
    const s = new PracticeSession(bar(), () => clock.t, null);
    s.midiEcho = echo;
    const press = (pitch: number, source: InputSource) =>
      s.input({ pitch, time: clock.t, confidence: 1, source });
    return { s, press, stopped };
  }

  it('lets go of the MIDI keys only, keeping keys held on the screen or the computer', async () => {
    const { s, press, stopped } = await session();
    press(60, 'midi'); // right: opens a hold
    press(61, 'touch');
    press(63, 'native-midi');
    s.releaseFrom(['midi', 'native-midi']);
    expect([...s.keys.keys()]).toEqual([61]);
    expect(s.holds.get(60)?.end).toBeDefined();
    expect(stopped.sort()).toEqual([60, 63]);
  });

  it('forgets a key once it came up, so a later release of the source does not touch it', async () => {
    const { s, press } = await session();
    press(61, 'midi');
    s.release(61);
    press(61, 'touch');
    s.releaseFrom(['midi']);
    expect(s.keys.has(61)).toBe(true);
  });

  it('still lets go of everything on releaseAll', async () => {
    const { s, press } = await session();
    press(60, 'midi');
    press(61, 'touch');
    s.releaseAll();
    expect(s.keys.size).toBe(0);
  });
});
