// One shared AudioContext. Safari only allows audio to start from a user gesture (spec §5), so
// the context is created and resumed inside click/tap handlers via unlockAudio().
import { t } from '../i18n';

let context: AudioContext | null = null;
/** True once the context has run. Until then its clock stands still, so `now()` uses the page's. */
let ran = false;
/** How often `now()` has switched to another clock: once, when sound first starts. */
let switches = 0;
/** How long `unlockAudio` waits for sound to start before going on without it. */
const RESUME_WAIT_MS = 2000;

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

/**
 * True while sound on this device is running: notes scheduled now are heard when they are due.
 * False again while iPadOS interrupts or suspends the context, so the next tap or key resumes it
 * (Practice.tsx); nothing resumes it without a gesture (Safari rules, docs/architecture.md).
 */
export function audioStarted(): boolean {
  return context !== null && context.state === 'running';
}

/**
 * Current time on the audio clock once it has run, or on the page's clock before: a context that
 * never starts would otherwise stop the falling notes and every run. Once it has run, the audio
 * clock stays the clock, even while iPadOS interrupts it (Siri, a call, the screen lock) or a route
 * change stalls it: a run then pauses with its sound and goes on where it was, and nothing is
 * scheduled ahead of a clock that stands still. What must not wait for the sound (a key's glow
 * fading after it is let go) runs on the page's clock meanwhile (`PracticeSession.frame`).
 */
export function now(): number {
  if (context && (ran || context.state === 'running')) {
    if (!ran) switches += 1;
    ran = true;
    return context.currentTime;
  }
  return performance.now() / 1000;
}

/**
 * How often `now()` has switched clocks (from the page's to the audio clock when sound first
 * starts). The practice session moves its kept times with a switch however small its step back: on
 * a page opened a moment ago the page's clock itself reads under half a second.
 */
export function clockSwitches(): number {
  return switches;
}
