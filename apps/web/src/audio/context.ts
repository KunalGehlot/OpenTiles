// One shared AudioContext. Safari only allows audio to start from a user gesture (spec §5), so
// the context is created and resumed inside click/tap handlers via unlockAudio().
import { t } from '../i18n';

let context: AudioContext | null = null;
/** How long `unlockAudio` waits for sound to start before going on without it. */
const RESUME_WAIT_MS = 2000;

/**
 * Clock snapshot needed from an AudioContext. Kept minimal so unit tests can drive it without
 * constructing a Web Audio context.
 */
export interface AudioClockSource {
  state: string;
  currentTime: number;
}

/**
 * Practice clock driven by AudioContext.currentTime while audio is running, falling back smoothly
 * to the page clock if iOS interrupts or suspends the context or stalls currentTime so animations
 * and key flashes never freeze.
 */
export class AudioClock {
  private everRan = false;
  private lastRaw = 0;
  private lastChangePerf = 0;
  private fallback = false;
  private anchorAudio = 0;
  private anchorPerf = 0;
  private lastReturned = 0;

  constructor(
    private readonly perfNow: () => number = () => performance.now() / 1000,
    private readonly stallSeconds = 0.25,
  ) {}

  now(ctx: AudioClockSource | null): number {
    const p = this.perfNow();
    if (ctx && ctx.state === 'running') {
      if (!this.everRan) {
        this.everRan = true;
        this.lastRaw = ctx.currentTime;
        this.lastChangePerf = p;
        this.fallback = false;
        this.lastReturned = ctx.currentTime;
        return this.lastReturned;
      }
      if (ctx.currentTime !== this.lastRaw) {
        this.lastRaw = ctx.currentTime;
        this.lastChangePerf = p;
        this.fallback = false;
        this.lastReturned = ctx.currentTime;
        return this.lastReturned;
      }
      if (this.fallback) {
        this.lastReturned = this.anchorAudio + (p - this.anchorPerf);
        return this.lastReturned;
      }
      if (p - this.lastChangePerf <= this.stallSeconds) {
        this.lastReturned = ctx.currentTime;
        return this.lastReturned;
      }
      this.fallback = true;
      this.anchorAudio = this.lastReturned;
      this.anchorPerf = p;
      this.lastReturned = this.anchorAudio + (p - this.anchorPerf);
      return this.lastReturned;
    }

    if (!this.everRan) return p;

    if (!this.fallback) {
      this.fallback = true;
      this.anchorAudio = this.lastReturned;
      this.anchorPerf = p;
    }
    this.lastReturned = this.anchorAudio + (p - this.anchorPerf);
    return this.lastReturned;
  }
}

const clock = new AudioClock();

export function audioContext(): AudioContext | null {
  return context;
}

/**
 * Call from a user-gesture handler. Returns the context, running unless the browser could not
 * start it within a moment: Firefox keeps `resume()` pending while it cannot open a sound device
 * or still blocks audio, and the button that asked for sound must not freeze because of that.
 */
export async function unlockAudio(): Promise<AudioContext> {
  if (!context) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) throw new Error(t('This browser does not support Web Audio.'));
    context = new Ctor({ latencyHint: 'interactive' });
  }
  if (context.state !== 'running') {
    let timer = 0;
    await Promise.race([
      context.resume(),
      new Promise<void>((resolve) => {
        timer = window.setTimeout(resolve, RESUME_WAIT_MS);
      }),
    ]).finally(() => window.clearTimeout(timer));
  }
  return context;
}

/** True while sound on this device is running: notes scheduled now are heard when they are due. */
export function audioStarted(): boolean {
  return context !== null && context.state === 'running';
}

/**
 * Current time on the audio clock once it has run, or on the page's clock before: a context that
 * never starts would otherwise stop the falling notes and every run. If iOS interrupts or stalls
 * the audio clock, `AudioClock` continues smoothly on the page clock until audio ticks again.
 */
export function now(): number {
  return clock.now(context);
}
