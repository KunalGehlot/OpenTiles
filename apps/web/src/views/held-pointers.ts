// The on-screen keys held by fingers or the mouse, and where the end of a pointer goes: to the key
// it holds, or to the loop drag (P2-08). Pure, so the order of the browser's pointerup,
// pointercancel and lostpointercapture events can be tested without a DOM (P5-09).
import type { LoopRange } from '@opentiles/practice';

export class HeldPointers {
  private readonly pitchOf = new Map<number, number>();
  /** How many pointers hold each pitch: two fingers on one key let it go when both lift. */
  private readonly count = new Map<number, number>();

  constructor(private readonly release: (pitch: number) => void) {}

  /** A pointer went down on `pitch`. */
  down(pointerId: number, pitch: number): void {
    this.end(pointerId);
    this.pitchOf.set(pointerId, pitch);
    this.count.set(pitch, (this.count.get(pitch) ?? 0) + 1);
  }

  /**
   * The pointer came up, was cancelled or lost its capture: its key is let go once no other
   * pointer holds it. Returns false for a pointer that holds no key (already ended, or dragging).
   */
  end(pointerId: number): boolean {
    const pitch = this.pitchOf.get(pointerId);
    if (pitch === undefined) return false;
    this.pitchOf.delete(pointerId);
    const left = (this.count.get(pitch) ?? 1) - 1;
    if (left > 0) {
      this.count.set(pitch, left);
    } else {
      this.count.delete(pitch);
      this.release(pitch);
    }
    return true;
  }

  /** Lets go of every held key once (the page hidden, the screen closing). */
  releaseAll(): void {
    const pitches = [...this.count.keys()];
    this.pitchOf.clear();
    this.count.clear();
    for (const pitch of pitches) this.release(pitch);
  }
}

/** What `endPointer` needs of the loop drag (`LoopDrag`). */
export interface PointerDrag {
  owns(pointerId: number): boolean;
  up(pointerId: number, y: number): LoopRange | null;
  cancel(): void;
}

/**
 * The end of a pointer (`type` is the DOM event's): a key it holds is let go; the drag's own
 * pointer finishes the drag, which sets bars only on a real pointerup at canvas height `y`.
 * Anything else, such as the lost capture that follows a key's pointerup, changes nothing, so one
 * finger tapping a key never cancels another finger's drag. Returns the bars to loop, if any.
 */
export function endPointer(
  type: string,
  pointerId: number,
  y: number,
  held: HeldPointers,
  drag: PointerDrag,
): LoopRange | null {
  if (held.end(pointerId)) return null;
  if (!drag.owns(pointerId)) return null;
  const range = type === 'pointerup' ? drag.up(pointerId, y) : null;
  drag.cancel();
  return range;
}
