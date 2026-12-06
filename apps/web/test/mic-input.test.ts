// The microphone input (spec §5): the real MicDetector between MicInput and a stand-in for the
// detector AudioWorklet, so the generation numbers MicInput checks are the ones the detector hands
// out. Only the browser's audio graph, the microphone and the engine's compilation are faked.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DetectorEvent } from '@opentiles/engine';
import type { NoteEvent } from '@opentiles/practice';

const audio = vi.hoisted(() => ({ state: 'running' as AudioContextState }));
vi.mock('../src/audio/context', () => ({
  unlockAudio: async () => ({
    state: audio.state,
    audioWorklet: { addModule: async () => {} },
    destination: {},
    createMediaStreamSource: () => ({ connect() {}, disconnect() {} }),
    createGain: () => ({ gain: { value: 1 }, connect() {}, disconnect() {} }),
  }),
}));
vi.mock('@opentiles/engine', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@opentiles/engine')>()),
  compileBestEngine: async () => ({ module: new ArrayBuffer(8), build: 'baseline' }),
}));

/** The detector worklet as the main thread sees it: messages in, messages out. */
class FakeWorkletNode {
  static last: FakeWorkletNode | null = null;
  /** Answers the detector's start-up: 'ready', or the error it reports. */
  static startup:
    | { type: 'ready'; sampleRate: number; version: number }
    | {
        type: 'error';
        message: string;
      } = { type: 'ready', sampleRate: 48000, version: 1 };
  readonly received: unknown[] = [];
  readonly port = {
    onmessage: null as ((e: { data: unknown }) => void) | null,
    postMessage: (msg: unknown) => this.received.push(msg),
  };
  constructor() {
    FakeWorkletNode.last = this;
    queueMicrotask(() => this.port.onmessage?.({ data: FakeWorkletNode.startup }));
  }
  connect() {}
  disconnect() {}
  /** Decisions coming back from the engine. */
  decide(events: Partial<DetectorEvent>[]) {
    const full = events.map((e) => ({
      kind: 'expected',
      pitch: 60,
      time: 1,
      confidence: 0.9,
      odd: 0,
      decidedAt: 1.05,
      generation: 0,
      ...e,
    }));
    this.port.onmessage?.({ data: { type: 'events', events: full } });
  }
}

function fakeMicrophone() {
  const track = { stopped: false, label: 'Built-in Microphone', stop: vi.fn() };
  track.stop.mockImplementation(() => (track.stopped = true));
  const getUserMedia = vi.fn(async (_constraints: MediaStreamConstraints) => ({
    getTracks: () => [track],
    getAudioTracks: () => [track],
  }));
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  return { track, getUserMedia };
}

const node = () => {
  const n = FakeWorkletNode.last;
  if (!n) throw new Error('no detector node');
  return n;
};
const expectedSets = () =>
  node().received.filter((m) => (m as { type: string }).type === 'expected');

describe('MicInput (spec §5)', () => {
  let mic: ReturnType<typeof fakeMicrophone>;
  let heard: NoteEvent[];

  beforeEach(() => {
    audio.state = 'running';
    FakeWorkletNode.last = null;
    FakeWorkletNode.startup = { type: 'ready', sampleRate: 48000, version: 1 };
    vi.stubGlobal('AudioWorkletNode', FakeWorkletNode);
    mic = fakeMicrophone();
    heard = [];
  });
  afterEach(() => vi.unstubAllGlobals());

  async function started() {
    const { MicInput } = await import('../src/input/mic-input');
    const input = new MicInput();
    input.onNote = (e) => heard.push(e);
    await input.start();
    return input;
  }

  it('opens the microphone without echo cancellation, noise suppression or gain control', async () => {
    await started();
    const audioConstraints = mic.getUserMedia.mock.calls[0]?.[0].audio;
    expect(audioConstraints).toMatchObject({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    });
  });

  it('passes on expected and wrong notes for the current step, and nothing else', async () => {
    const input = await started();
    input.setExpected([60, 64]);
    node().decide([
      { kind: 'expected', pitch: 60, time: 2.5, confidence: 0.8, generation: 1 },
      { kind: 'wrong', pitch: 61, time: 2.6, confidence: 0.7, generation: 1 },
      { kind: 'onset', pitch: 0, generation: 1 },
      { kind: 'rejected', pitch: 62, generation: 1 },
    ]);
    expect(heard).toEqual([
      { pitch: 60, time: 2.5, confidence: 0.8, source: 'microphone' },
      { pitch: 61, time: 2.6, confidence: 0.7, source: 'microphone' },
    ]);
  });

  it('drops late decisions about a step the learner has already left', async () => {
    const input = await started();
    const raw: DetectorEvent[] = [];
    input.onDetector = (events) => raw.push(...events);
    // Nothing expected yet: a decision now is about no step at all.
    node().decide([{ pitch: 55, generation: 0 }]);
    input.setExpected([60]);
    input.setExpected([62]);
    node().decide([
      { pitch: 60, generation: 1 },
      { pitch: 62, generation: 2 },
    ]);
    expect(heard.map((e) => e.pitch)).toEqual([62]);
    // Diagnostics still see every decision.
    expect(raw.map((e) => e.pitch)).toEqual([55, 60, 62]);
  });

  it('applies notes expected before the microphone started once it has', async () => {
    const { MicInput } = await import('../src/input/mic-input');
    const input = new MicInput();
    input.onNote = (e) => heard.push(e);
    input.setExpected([67, 71]);
    await input.start();
    expect(expectedSets()).toEqual([{ type: 'expected', pitches: [67, 71] }]);
    node().decide([{ pitch: 67, generation: 1 }]);
    expect(heard.map((e) => e.pitch)).toEqual([67]);
  });

  it('listens for the current notes again after a restart, not the ones from before the first start', async () => {
    const { MicInput } = await import('../src/input/mic-input');
    const input = new MicInput();
    input.onNote = (e) => heard.push(e);
    input.setExpected([67]);
    await input.start();
    input.setExpected([69]);
    input.stop();
    await input.start();
    // The new detector counts its own generations; the step is still the one with 69.
    expect(expectedSets()).toEqual([{ type: 'expected', pitches: [69] }]);
    node().decide([{ pitch: 69, generation: 1 }]);
    expect(heard.map((e) => e.pitch)).toEqual([69]);

    // Set after start only, the notes are still sent to the next detector.
    const other = new MicInput();
    await other.start();
    other.setExpected([60]);
    other.setExpected([62]);
    other.stop();
    await other.start();
    expect(expectedSets()).toEqual([{ type: 'expected', pitches: [62] }]);
  });

  it('does not open the microphone when sound cannot start', async () => {
    audio.state = 'suspended';
    await expect(started()).rejects.toThrow('Sound could not be started');
    expect(mic.getUserMedia).not.toHaveBeenCalled();
  });

  it('closes the microphone when the detector fails to start', async () => {
    FakeWorkletNode.startup = { type: 'error', message: 'engine failed' };
    await expect(started()).rejects.toThrow('engine failed');
    expect(mic.track.stop).toHaveBeenCalledTimes(1);
  });

  it('closes the microphone and hears nothing more once stopped', async () => {
    const input = await started();
    input.setExpected([60]);
    const port = node().port;
    input.stop();
    expect(mic.track.stop).toHaveBeenCalledTimes(1);
    expect(port.onmessage).toBeNull();
    expect(input.deviceKey).toBe('default');
  });
});
