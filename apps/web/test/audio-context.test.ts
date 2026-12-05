// The practice clock (`now()`) and whether sound is running (`audioStarted()`), over a fake
// AudioContext whose state and currentTime the test sets, and a fake page clock.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

class FakeContext {
  static last: FakeContext | null = null;
  state = 'suspended';
  currentTime = 0;
  constructor() {
    FakeContext.last = this;
  }
  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }
}

let perfMs = 10_000;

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

async function audio() {
  vi.resetModules();
  return import('../src/audio/context');
}

describe('the practice clock', () => {
  it('runs on the page clock until sound has started', async () => {
    const a = await audio();
    expect(a.now()).toBe(10);
    perfMs = 10_500;
    expect(a.now()).toBe(10.5);
    expect(a.audioStarted()).toBe(false);
  });

  it('is the audio clock once sound runs', async () => {
    const a = await audio();
    await a.unlockAudio();
    const ctx = FakeContext.last as FakeContext;
    ctx.currentTime = 0.25;
    expect(a.now()).toBe(0.25);
    expect(a.audioStarted()).toBe(true);
  });

  it('stands still while iPadOS interrupts the sound and goes on from there, never back', async () => {
    const a = await audio();
    await a.unlockAudio();
    const ctx = FakeContext.last as FakeContext;
    ctx.currentTime = 1.5;
    expect(a.now()).toBe(1.5);
    ctx.state = 'interrupted';
    perfMs += 3000;
    expect(a.now()).toBe(1.5);
    // A tap must resume it: audioStarted() says it is not running.
    expect(a.audioStarted()).toBe(false);
    ctx.state = 'running';
    expect(a.now()).toBe(1.5);
    ctx.currentTime = 1.52;
    expect(a.now()).toBe(1.52);
    expect(a.audioStarted()).toBe(true);
  });

  it('stays on the audio clock while a dropout stalls it with the state still running', async () => {
    const a = await audio();
    await a.unlockAudio();
    const ctx = FakeContext.last as FakeContext;
    ctx.currentTime = 3;
    expect(a.now()).toBe(3);
    perfMs += 800;
    expect(a.now()).toBe(3);
    ctx.currentTime = 3.02;
    expect(a.now()).toBe(3.02);
  });
});
