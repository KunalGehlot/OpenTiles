// The Player's output in the iPad app (P6-12): midiOutputPort goes through CoreMIDI there, with one
// connection kept for the page. The plugin is stood in for; its own tests are in native-midi.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (payload: unknown) => void;

const shell = vi.hoisted(() => {
  const state = {
    failStarts: 0,
    starts: 0,
    destinations: [] as { id: number; name: string }[],
    sources: [] as { id: number; name: string }[],
    listeners: new Map<string, Set<(payload: unknown) => void>>(),
    sent: [] as { destination: number; messages: { data: number[] }[] }[],
  };
  const plugin = {
    start: async () => {
      state.starts += 1;
      if (state.failStarts > 0) {
        state.failStarts -= 1;
        throw new Error('MIDIClientCreateWithBlock failed (OSStatus -50).');
      }
      return { sources: state.sources };
    },
    stop: async () => {},
    listDestinations: async () => ({ destinations: state.destinations }),
    getTime: async () => ({ time: 1 }),
    send: async (options: (typeof state.sent)[number]) => {
      state.sent.push(options);
      return { sent: true };
    },
    flush: async () => {},
    addListener: async (eventName: string, listener: (payload: unknown) => void) => {
      const set = state.listeners.get(eventName) ?? new Set();
      state.listeners.set(eventName, set);
      set.add(listener);
      return { remove: async () => void set.delete(listener) };
    },
  };
  return { state, plugin };
});
vi.mock('@opentiles/capacitor-core-midi', () => ({ CoreMidi: shell.plugin }));

const emit = (eventName: string, payload: unknown) =>
  shell.state.listeners.get(eventName)?.forEach((l: Listener) => l(payload));
const setDestinations = (destinations: { id: number; name: string }[]) => {
  shell.state.destinations = destinations;
  emit('destinationsChanged', { destinations });
};

async function load() {
  // The connection is kept per page (module), so each test starts with a fresh one.
  vi.resetModules();
  return import('../src/input/midi-input');
}

describe('the Player’s output in the iPad app (P6-12)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('Capacitor', {
      isNativePlatform: () => true,
      isPluginAvailable: (name: string) => name === 'CoreMidi',
    });
    Object.assign(shell.state, {
      failStarts: 0,
      starts: 0,
      sources: [{ id: 7, name: 'Digital Piano' }],
      destinations: [
        { id: 8, name: 'Digital Piano' },
        { id: 9, name: 'Sound Module' },
      ],
      sent: [],
    });
    shell.state.listeners.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('plays on the keyboard’s own destination through CoreMIDI, or the one named', async () => {
    const { midiOutputPort } = await load();
    const port = await midiOutputPort();
    expect(port?.name).toBe('Digital Piano');
    port?.sink.send([0x90, 60, 80]);
    await vi.advanceTimersByTimeAsync(0);
    expect(shell.state.sent).toEqual([{ destination: 8, messages: [{ data: [0x90, 60, 80] }] }]);

    expect((await midiOutputPort('Sound Module'))?.name).toBe('Sound Module');
    // One CoreMIDI connection for the page, however often the Player asks.
    expect(shell.state.starts).toBe(1);
  });

  it('finds nothing when CoreMIDI fails to start, and tries again next time', async () => {
    shell.state.failStarts = 1;
    const { midiOutputPort } = await load();
    expect(await midiOutputPort()).toBeNull();
    expect((await midiOutputPort())?.name).toBe('Digital Piano');
    expect(shell.state.starts).toBe(2);
  });

  it('says when its destination goes, not when another one does, and stops after unwatch', async () => {
    const { midiOutputPort } = await load();
    const port = await midiOutputPort();
    const gone = vi.fn();
    const unwatch = port?.watch(gone);

    setDestinations([{ id: 8, name: 'Digital Piano' }]);
    expect(gone).not.toHaveBeenCalled();
    setDestinations([]);
    expect(gone).toHaveBeenCalledTimes(1);

    unwatch?.();
    setDestinations([{ id: 9, name: 'Sound Module' }]);
    expect(gone).toHaveBeenCalledTimes(1);
  });
});
