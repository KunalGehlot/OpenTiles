// Dragging above the falling notes selects bars to loop (P2-08); only a finished drag sets them.
import type { Song } from '@opentiles/song-model';
import { describe, expect, it } from 'vitest';
import { endPointer, HeldPointers } from '../src/views/held-pointers';
import { LoopDrag } from '../src/views/loop-drag';
import type { PracticeRenderer } from '../src/views/renderer';
import type { PracticeSession } from '../src/views/session';

/** Eight bars of 4/4; nothing but the bar lines matters here (CC0). */
const song = {
  measures: Array.from({ length: 8 }, (_, i) => ({
    index: i,
    number: String(i + 1),
    sourceIndex: i,
    startBeat: i * 4,
    lengthBeats: 4,
  })),
  lengthBeats: 32,
} as unknown as Song;

function rig() {
  // 10 px a beat above a keyboard at y = 400.
  const renderer = {
    keyboardTop: 400,
    preview: null,
    beatAtY: (y: number, beat: number) => beat + (400 - y) / 10,
  } as unknown as PracticeRenderer;
  const session = { song, beat: 0 } as unknown as PracticeSession;
  const drag = new LoopDrag(session, () => renderer);
  const held = new HeldPointers(() => {});
  return { drag, held, renderer };
}

describe('loop drag', () => {
  it('knows which pointer it belongs to', () => {
    const { drag } = rig();
    expect(drag.owns(1)).toBe(false);
    drag.down(1, 390);
    expect(drag.owns(1)).toBe(true);
    expect(drag.owns(2)).toBe(false);
    drag.cancel();
    expect(drag.owns(1)).toBe(false);
  });

  it('sets bars on a finished drag', () => {
    const { drag, held } = rig();
    drag.down(1, 390); // bar 1
    drag.move(1, 300);
    expect(endPointer('pointerup', 1, 200, held, drag)).toEqual({ fromMeasure: 0, toMeasure: 5 });
  });

  it('sets no bars when the drag loses its pointer capture before the finger lifts', () => {
    const { drag, held, renderer } = rig();
    drag.down(1, 390);
    drag.move(1, 300);
    expect(renderer.preview).not.toBeNull();
    expect(endPointer('lostpointercapture', 1, 200, held, drag)).toBeNull();
    expect(drag.dragging).toBe(false);
    expect(renderer.preview).toBeNull();
  });
});
