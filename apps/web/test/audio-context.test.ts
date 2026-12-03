import { describe, expect, it } from 'vitest';
import { AudioClock } from '../src/audio/context';

describe('AudioClock', () => {
  it('uses the page clock before the audio context has ever run', () => {
    let perf = 10;
    const clock = new AudioClock(() => perf);
    expect(clock.now(null)).toBe(10);
    perf = 10.5;
    expect(clock.now({ state: 'suspended', currentTime: 0 })).toBe(10.5);
  });

  it('uses AudioContext.currentTime while audio is actively running', () => {
    let perf = 10;
    const clock = new AudioClock(() => perf);
    expect(clock.now({ state: 'running', currentTime: 0.25 })).toBe(0.25);
    perf = 10.02;
    expect(clock.now({ state: 'running', currentTime: 0.27 })).toBe(0.27);
  });

  it('continues smoothly on the page clock when iOS interrupts or suspends the context', () => {
    let perf = 10;
    const clock = new AudioClock(() => perf);
    expect(clock.now({ state: 'running', currentTime: 1.5 })).toBe(1.5);
    // iOS interrupts the AudioContext and freezes currentTime.
    perf = 10.1;
    expect(clock.now({ state: 'interrupted', currentTime: 1.5 })).toBeCloseTo(1.5, 6);
    perf = 10.5;
    expect(clock.now({ state: 'suspended', currentTime: 1.5 })).toBeCloseTo(1.9, 6);
    // Audio resumes and currentTime ticks again.
    perf = 10.6;
    expect(clock.now({ state: 'running', currentTime: 1.52 })).toBeCloseTo(1.52, 6);
  });

  it('falls back smoothly when currentTime stalls while state stays running', () => {
    let perf = 20;
    const clock = new AudioClock(() => perf, 0.25);
    expect(clock.now({ state: 'running', currentTime: 3.0 })).toBe(3.0);
    // Within stall window: normal audio buffer cadence still returns currentTime.
    perf = 20.1;
    expect(clock.now({ state: 'running', currentTime: 3.0 })).toBe(3.0);
    // Beyond 0.25s with unchanged currentTime: fall back smoothly until currentTime moves.
    perf = 20.3;
    expect(clock.now({ state: 'running', currentTime: 3.0 })).toBeCloseTo(3.0, 6);
    perf = 20.8;
    expect(clock.now({ state: 'running', currentTime: 3.0 })).toBeCloseTo(3.5, 6);
    // Even if another frame passes at 3.0s while in fallback, it keeps advancing smoothly.
    perf = 21.0;
    expect(clock.now({ state: 'running', currentTime: 3.0 })).toBeCloseTo(3.7, 6);
    // Once currentTime ticks again, return to the audio clock.
    perf = 21.05;
    expect(clock.now({ state: 'running', currentTime: 3.02 })).toBeCloseTo(3.02, 6);
  });
});
