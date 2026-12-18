import { describe, expect, it } from 'vitest';
import { compactControls } from '../src/practice/compact';

// P5-09, ADR 0029: the tempo, the metronome and the view switch move into Options on a window at
// most 30 rem wide or 32.5 rem tall, in rem of the page's root size (20 px with Large print).
describe('compactControls', () => {
  it('is compact at a third of an iPad and on a short window', () => {
    for (const [w, h] of [
      [320, 744],
      [375, 834],
      [700, 450],
      [820, 375],
      [480, 1000],
      [1194, 520],
    ]) {
      expect(compactControls(w!, h!, 16), `${w}×${h}`).toBe(true);
    }
  });

  it('is not compact on a full-screen iPad either way up, a half-width window or a desktop', () => {
    for (const [w, h] of [
      [834, 1194],
      [1194, 834],
      [744, 1133],
      [1133, 744],
      [1080, 810],
      [1280, 720],
      [1194, 600],
      [1180, 521],
      [507, 744],
      [481, 521],
    ]) {
      expect(compactControls(w!, h!, 16), `${w}×${h}`).toBe(false);
    }
  });

  it('grows with Large print, but never takes in a full-screen iPad', () => {
    expect(compactControls(1194, 600, 20)).toBe(true);
    expect(compactControls(1180, 521, 20)).toBe(true);
    expect(compactControls(600, 900, 20)).toBe(true);
    expect(compactControls(601, 651, 20)).toBe(false);
    for (const [w, h] of [
      [744, 1133],
      [1133, 744],
      [834, 1194],
      [1194, 834],
      [1280, 720],
      [1080, 810],
    ]) {
      expect(compactControls(w!, h!, 20), `${w}×${h} Large print`).toBe(false);
    }
  });

  it('falls back to 16 px for a root size it cannot read', () => {
    expect(compactControls(1194, 600, 0)).toBe(false);
    expect(compactControls(1194, 600, Number.NaN)).toBe(false);
    expect(compactControls(320, 744, Number.NaN)).toBe(true);
  });
});
