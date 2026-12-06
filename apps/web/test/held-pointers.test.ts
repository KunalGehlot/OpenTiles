// Fingers and the mouse on the on-screen keyboard and the loop drag above it: every key a pointer
// holds is let go exactly once, whatever order the browser's up, cancel and lost-capture events
// come in.
import type { LoopRange } from '@opentiles/practice';
import { describe, expect, it } from 'vitest';
import { endPointer, HeldPointers } from '../src/views/held-pointers';

function rig() {
  const released: number[] = [];
  const held = new HeldPointers((pitch) => released.push(pitch));
  const drag = {
    pointer: null as number | null,
    cancelled: 0,
    owns(id: number) {
      return this.pointer === id;
    },
    up(id: number): LoopRange | null {
      return this.owns(id) ? { fromMeasure: 1, toMeasure: 2 } : null;
    },
    cancel() {
      this.pointer = null;
      this.cancelled += 1;
    },
  };
  return { held, drag, released };
}

describe('held pointers', () => {
  it("leaves one finger's loop drag alone when another finger lets go of a key", () => {
    const { held, drag, released } = rig();
    drag.pointer = 1;
    held.down(2, 60);
    expect(endPointer('pointerup', 2, 0, held, drag)).toBeNull();
    // The lost capture that follows the key's pointerup.
    expect(endPointer('lostpointercapture', 2, 0, held, drag)).toBeNull();
    expect(released).toEqual([60]);
    expect(drag.owns(1)).toBe(true);
    expect(drag.cancelled).toBe(0);
    expect(endPointer('pointerup', 1, 0, held, drag)).toEqual({ fromMeasure: 1, toMeasure: 2 });
  });

  it('sets no loop when the drag pointer is cancelled or loses its capture', () => {
    for (const type of ['pointercancel', 'lostpointercapture']) {
      const { held, drag } = rig();
      drag.pointer = 1;
      expect(endPointer(type, 1, 0, held, drag)).toBeNull();
      expect(drag.cancelled).toBe(1);
    }
  });

  it('releases a key a pointer loses its capture on', () => {
    const { held, drag, released } = rig();
    held.down(3, 64);
    endPointer('lostpointercapture', 3, 0, held, drag);
    endPointer('pointerup', 3, 0, held, drag);
    expect(released).toEqual([64]);
  });

  it('keeps a key down while a second finger still holds it', () => {
    const { held, drag, released } = rig();
    held.down(1, 60);
    held.down(2, 60);
    endPointer('pointerup', 1, 0, held, drag);
    expect(released).toEqual([]);
    endPointer('pointerup', 2, 0, held, drag);
    expect(released).toEqual([60]);
  });

  it('releaseAll lets go of each held key once and forgets the pointers', () => {
    const { held, drag, released } = rig();
    held.down(1, 60);
    held.down(2, 60);
    held.down(3, 62);
    held.releaseAll();
    expect(released.sort()).toEqual([60, 62]);
    endPointer('pointerup', 1, 0, held, drag);
    endPointer('pointerup', 3, 0, held, drag);
    held.releaseAll();
    expect(released).toHaveLength(2);
  });
});
