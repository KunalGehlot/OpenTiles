import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NoteEvent } from '@opentiles/practice';
import type { MidiKeyboardInput } from '../src/input/midi-input';

// The practice clock (the AudioContext clock once audio runs), set apart from performance.now() so
// a note that kept the wrong clock's time shows.
const clocks = vi.hoisted(() => ({ audio: 12.5 }));
vi.mock('../src/audio/context', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/audio/context')>()),
  now: () => clocks.audio,
}));

/** A `midimessage` event with these bytes, stamped on the performance clock (milliseconds). */
function midiMessage(bytes: number[], timeStamp: number): Event {
  const e = Object.assign(new Event('midimessage'), { data: new Uint8Array(bytes) });
  // Event.timeStamp is a read-only accessor, so it is defined on the event itself.
  Object.defineProperty(e, 'timeStamp', { value: timeStamp });
  return e;
}

// A Web MIDI stand-in built on EventTarget, so listeners behave as in a browser.
class FakeInput extends EventTarget {
  readonly state = 'connected';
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
  press(pitch: number) {
    const e = Object.assign(new Event('midimessage'), {
      data: new Uint8Array([0x90, pitch, 100]),
    });
    this.dispatchEvent(e);
  }
  send(bytes: number[], timeStamp: number) {
    this.dispatchEvent(midiMessage(bytes, timeStamp));
  }
}

class FakeOutput {
  state: 'connected' | 'disconnected' = 'connected';
  readonly sent: number[][] = [];
  constructor(
    readonly id: string,
    readonly name: string,
  ) {}
  send = (data: number[]) => {
    if (this.state === 'disconnected') throw new DOMException('gone', 'InvalidStateError');
    this.sent.push([...data]);
  };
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
}

async function load() {
  vi.resetModules();
  return import('../src/input/midi-input');
}

function listen(input: { onNote: (e: NoteEvent) => void }): number[] {
  const heard: number[] = [];
  input.onNote = (e) => heard.push(e.pitch);
  return heard;
}

describe('Web MIDI input (P5-12)', () => {
  let keyboard: FakeInput;
  let access: FakeAccess;
  let requestMIDIAccess: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    keyboard = new FakeInput('in', 'Test Keyboard');
    access = new FakeAccess(keyboard);
    requestMIDIAccess = vi.fn(async () => access);
    vi.stubGlobal('navigator', { requestMIDIAccess });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('asks the browser once per page, however many screens connect', async () => {
    const { MidiInput } = await load();
    const settings = new MidiInput();
    const practice = new MidiInput();
    await settings.start();
    await practice.start();
    expect(requestMIDIAccess).toHaveBeenCalledTimes(1);
    expect(practice.deviceNames).toEqual(['Test Keyboard']);
    expect(keyboard.connection).toBe('open');
  });

  it('keeps the keyboard for the next screen when one stops', async () => {
    const { MidiInput } = await load();
    const first = new MidiInput();
    const firstHeard = listen(first);
    await first.start();
    keyboard.press(60);
    first.stop();

    const next = new MidiInput();
    const nextHeard = listen(next);
    await next.start();
    keyboard.press(62);

    expect(firstHeard).toEqual([60]);
    expect(nextHeard).toEqual([62]);
    expect(requestMIDIAccess).toHaveBeenCalledTimes(1);
    expect(keyboard.connection).toBe('open');
  });

  it('lets two screens listen at once without taking the keyboard from each other', async () => {
    const { MidiInput } = await load();
    const a = new MidiInput();
    const b = new MidiInput();
    const aHeard = listen(a);
    const bHeard = listen(b);
    await a.start();
    await b.start();
    keyboard.press(64);
    expect(aHeard).toEqual([64]);
    expect(bHeard).toEqual([64]);
  });

  it('hears a keyboard switched on later, once', async () => {
    const { MidiInput } = await load();
    const input = new MidiInput();
    const heard = listen(input);
    const names: string[][] = [];
    input.onDevicesChanged = (n) => names.push(n);
    await input.start();
    const later = new FakeInput('in2', 'Second Keyboard');
    access.inputs.set(later.id, later);
    access.dispatchEvent(new Event('statechange'));
    access.dispatchEvent(new Event('statechange'));
    later.press(65);
    expect(heard).toEqual([65]);
    expect(names.at(-1)).toEqual(['Test Keyboard', 'Second Keyboard']);
  });

  it('asks again while a request is still waiting on the prompt, then keeps one access', async () => {
    // The first request waits on a permission prompt the learner never sees; pressing Connect
    // again must ask again (so the browser shows its prompt again), not wait on the old request.
    requestMIDIAccess.mockReturnValueOnce(new Promise(() => {}));
    const { MidiInput } = await load();
    void new MidiInput().start();
    const input = new MidiInput();
    await input.start();
    await new MidiInput().start();
    expect(requestMIDIAccess).toHaveBeenCalledTimes(2);
    expect(input.deviceNames).toEqual(['Test Keyboard']);
  });

  it('asks again after a refusal, so allowing MIDI later works', async () => {
    requestMIDIAccess.mockRejectedValueOnce(new DOMException('no', 'NotAllowedError'));
    const { MidiInput } = await load();
    await expect(new MidiInput().start()).rejects.toThrow('no');
    const input = new MidiInput();
    await input.start();
    expect(requestMIDIAccess).toHaveBeenCalledTimes(2);
    expect(input.deviceNames).toEqual(['Test Keyboard']);
  });
});

describe('Web MIDI notes, releases and their times (P5-12)', () => {
  let keyboard: FakeInput;
  const notes: NoteEvent[] = [];
  const releases: [number, number][] = [];

  beforeEach(async () => {
    keyboard = new FakeInput('in', 'Test Keyboard');
    vi.stubGlobal('navigator', { requestMIDIAccess: async () => new FakeAccess(keyboard) });
    // performance.now() is 5 s into the page; the practice clock reads 12.5 s.
    vi.spyOn(performance, 'now').mockReturnValue(5000);
    notes.length = 0;
    releases.length = 0;
    const { MidiInput } = await load();
    const input = new MidiInput();
    input.onNote = (e) => notes.push(e);
    input.onRelease = (pitch, time) => releases.push([pitch, time]);
    await input.start();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('turns a key press into a note on the practice clock, at the moment it was played', () => {
    // Pressed 30 ms before the message is handled: 12.5 s − 0.03 s on the practice clock.
    keyboard.send([0x90, 60, 100], 4970);
    expect(notes).toEqual([
      { pitch: 60, time: expect.closeTo(12.47, 9), velocity: 100, confidence: 1, source: 'midi' },
    ]);
    expect(releases).toEqual([]);
  });

  it('hears every channel', () => {
    keyboard.send([0x9f, 21, 1], 5000);
    expect(notes.map((n) => [n.pitch, n.velocity])).toEqual([[21, 1]]);
  });

  it('releases a key on note-off and on note-on with velocity 0, never pressing it', () => {
    keyboard.send([0x90, 60, 100], 4900);
    keyboard.send([0x80, 60, 64], 4980);
    keyboard.send([0x93, 64, 0], 4990);
    expect(notes.map((n) => n.pitch)).toEqual([60]);
    expect(releases).toEqual([
      [60, expect.closeTo(12.48, 9)],
      [64, expect.closeTo(12.49, 9)],
    ]);
  });

  it('places a note with a stamp from another clock, or none, at "now"', () => {
    keyboard.send([0x90, 60, 100], 3000); // two seconds away: not this clock
    keyboard.send([0x90, 62, 100], 0); // no stamp at all
    keyboard.send([0x80, 60, 0], 7000);
    expect(notes.map((n) => n.time)).toEqual([12.5, 12.5]);
    expect(releases).toEqual([[60, 12.5]]);
  });

  it('never places a note in the future', () => {
    keyboard.send([0x90, 60, 100], 5010); // 10 ms ahead: clock jitter
    expect(notes.map((n) => n.time)).toEqual([12.5]);
  });

  it('ignores the sustain pedal, clock ticks and incomplete messages', () => {
    keyboard.send([0xb0, 64, 127], 5000);
    keyboard.send([0xf8], 5000);
    // Web MIDI hands over whole messages; two data bytes on their own (running status) are not
    // a note.
    keyboard.send([60, 100], 5000);
    keyboard.send([0x90, 60], 5000);
    expect(notes).toEqual([]);
    expect(releases).toEqual([]);
  });
});

describe('the Player’s Web MIDI output (P6-05)', () => {
  let access: FakeAccess;
  let piano: FakeOutput;
  let synth: FakeOutput;

  beforeEach(() => {
    piano = new FakeOutput('out-1', 'Test Keyboard');
    synth = new FakeOutput('out-2', 'Other Synth');
    access = new FakeAccess(new FakeInput('in', 'Test Keyboard'), synth, piano);
    vi.stubGlobal('navigator', { requestMIDIAccess: async () => access });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('plays on the output named, else on the connected keyboard’s own output', async () => {
    const { midiOutputPort } = await load();
    const named = await midiOutputPort('Other Synth');
    expect(named?.name).toBe('Other Synth');
    named?.sink.send([0x90, 60, 80]);
    expect(synth.sent).toEqual([[0x90, 60, 80]]);

    const automatic = await midiOutputPort();
    expect(automatic?.name).toBe('Test Keyboard');
    automatic?.sink.send([0x80, 60, 0]);
    expect(piano.sent).toEqual([[0x80, 60, 0]]);
  });

  it('finds nothing to play on when no output matches and there is more than one', async () => {
    access.inputs.clear();
    const { midiOutputPort } = await load();
    expect(await midiOutputPort('Gone')).toBeNull();
  });

  it('says once the output is unplugged, not while it stays, and stops saying after unwatch', async () => {
    const { midiOutputPort } = await load();
    const port = await midiOutputPort('Test Keyboard');
    const gone = vi.fn();
    const unwatch = port?.watch(gone);
    // Another device changing leaves this output where it is.
    synth.state = 'disconnected';
    access.dispatchEvent(new Event('statechange'));
    expect(gone).not.toHaveBeenCalled();

    piano.state = 'disconnected';
    access.dispatchEvent(new Event('statechange'));
    expect(gone).toHaveBeenCalledTimes(1);
    // Notes to an unplugged output are dropped, not thrown into the drawing loop.
    expect(() => port?.sink.send([0x90, 60, 80])).not.toThrow();

    unwatch?.();
    access.dispatchEvent(new Event('statechange'));
    expect(gone).toHaveBeenCalledTimes(1);
  });
});

describe('waiting on the browser’s MIDI prompt', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const fakeInput = (start: () => Promise<void>) => ({ start }) as unknown as MidiKeyboardInput;

  it('says where the prompt is when the browser has not answered after a moment', async () => {
    const { startMidiInput } = await load();
    let answer = () => {};
    const waiting = vi.fn();
    const started = startMidiInput(
      fakeInput(() => new Promise<void>((resolve) => (answer = resolve))),
      waiting,
    );
    await vi.advanceTimersByTimeAsync(1000);
    expect(waiting).toHaveBeenCalledTimes(1);
    answer();
    await started;
  });

  it('says nothing when access comes at once', async () => {
    const { startMidiInput } = await load();
    const waiting = vi.fn();
    await startMidiInput(
      fakeInput(async () => {}),
      waiting,
    );
    await vi.advanceTimersByTimeAsync(2000);
    expect(waiting).not.toHaveBeenCalled();
  });

  it('names Firefox’s add-on prompt in Firefox and the Allow button elsewhere', async () => {
    const { midiWaitingMessage } = await load();
    expect(midiWaitingMessage('Mozilla/5.0 (Macintosh) Gecko/20100101 Firefox/157.0')).toContain(
      'add-on',
    );
    expect(midiWaitingMessage('Mozilla/5.0 (Macintosh) Chrome/154.0.0.0 Safari/537.36')).toContain(
      'Allow',
    );
  });
});
