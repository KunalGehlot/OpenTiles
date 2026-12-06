// One shared AudioContext. Safari only allows audio to start from a user gesture (spec §5), so
// the context is created and resumed inside click/tap handlers via unlockAudio().
import { t } from '../i18n';
import type { Instrument, Voice } from './instrument';

let context: AudioContext | null = null;
/** True once the context has run. Until then its clock stands still, so `now()` uses the page's. */
let ran = false;
/** How often `now()` has switched to another clock: once, when sound first starts. */
let switches = 0;
/** True once the context has been seen running: from then on a stop is a pause, not a lock. */
let started = false;
/** How long `unlockAudio` waits for sound to start before going on without it. */
const RESUME_WAIT_MS = 2000;
/**
 * True while a try to start sound is on its way (at most `RESUME_WAIT_MS`): the key the same tap
 * pressed is handed over, so the note that brings sound back is heard as it starts.
 */
let resuming = false;
/** Called whenever the context may have changed state (`onSoundChange`). */
const soundListeners = new Set<() => void>();

function soundChanged(): void {
  if (context?.state === 'running') started = true;
  for (const fn of soundListeners) fn();
}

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
    // Test doubles may have no events; the screen then hears of changes from the calls here.
    context.addEventListener?.('statechange', soundChanged);
  }
  if (context.state !== 'running') {
    let timer = 0;
    resuming = true;
    await Promise.race([
      context.resume(),
      new Promise<void>((resolve) => {
        timer = window.setTimeout(resolve, RESUME_WAIT_MS);
      }),
    ]).finally(() => {
      window.clearTimeout(timer);
      resuming = false;
    });
  }
  // WebKit does not always fire statechange when it lets sound run again.
  soundChanged();
  return context;
}

/**
 * True while sound on this device had run and is now held up: iPadOS interrupted it (Siri, a call,
 * the screen lock, another app's audio) or suspended it. False before sound ever started, which is
 * a locked context, not a paused one. Notes handed to it meanwhile are not heard but queue up, and
 * would all sound at once when it runs again (P5-09).
 */
export function soundPaused(): boolean {
  if (!context) return false;
  if (context.state === 'running') {
    started = true;
    return false;
  }
  return (started || ran) && !resuming;
}

/**
 * Calls `fn` whenever the context may have changed state (its statechange event, and each try to
 * start it). Works before the context exists. Returns the unsubscribe.
 */
export function onSoundChange(fn: () => void): () => void {
  soundListeners.add(fn);
  return () => {
    soundListeners.delete(fn);
  };
}

const silent: Voice = { stop: () => {} };

/**
 * This device's instrument, handed nothing while its sound is held up (`soundPaused`): a key tapped,
 * a MIDI key echoed or the other hand played then is judged but not queued, so nothing bursts out
 * when the sound comes back. A MIDI keyboard's own sound is not held up and is not wrapped.
 */
export function whileSoundRuns(device: Instrument): Instrument {
  return {
    get volume() {
      return device.volume;
    },
    set volume(v: number) {
      device.volume = v;
    },
    get lookAhead() {
      return device.lookAhead;
    },
    noteOn: (pitch, velocity, when) =>
      soundPaused() ? silent : device.noteOn(pitch, velocity, when),
    play: (pitch, when, duration, velocity, held) =>
      soundPaused() ? silent : device.play(pitch, when, duration, velocity, held),
    pedal: (pedal, value, when) => {
      if (!soundPaused()) device.pedal?.(pedal, value, when);
    },
    click: (when, accent) => {
      if (!soundPaused()) device.click(when, accent);
    },
    silence: () => device.silence?.(),
  };
}

/**
 * True while sound on this device is running: notes scheduled now are heard when they are due.
 * False again while iPadOS interrupts or suspends the context, so the next tap or key resumes it
 * (Practice.tsx); in a browser nothing resumes it without a gesture, and in the iPad app a MIDI key
 * does too (Safari rules, docs/architecture.md).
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
