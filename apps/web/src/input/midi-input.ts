// MIDI keyboard input. Browsers use Web MIDI, which no iOS/iPadOS browser and no macOS Safari has
// (spec §5); the iPad app reads keyboards through CoreMIDI instead (native-midi-input.ts). Callers
// feature-detect with midiSupported(), get the right input from createMidiInput(), and offer the
// microphone when there is none.
import type { InputAdapter, NoteEvent } from '@opentiles/practice';
import { now } from '../audio/context';
import { audioTimeOf } from './clock-sync';
import { parseMidiMessage } from './midi-message';
import { t } from '../i18n';
import { NativeMidiInput, nativeMidiAvailable } from './native-midi-input';
import type { MidiSink } from '../audio/midi-out';
import { pickOutput } from './pick-output';

export { pickOutput };

/** What the practice screen needs from a MIDI keyboard, wherever its notes come from. */
export interface MidiKeyboardInput extends InputAdapter {
  onRelease: (pitch: number, time: number) => void;
  /**
   * Keys still down on a keyboard that went away (unplugged, switched off, a Bluetooth one out of
   * range): their note-offs will never come. Each is let go at `time`; by default through
   * `onRelease`.
   */
  onKeysLost: (pitches: number[], time: number) => void;
  onDevicesChanged: (names: string[]) => void;
  /** The keyboards connected now; one that went away is gone from here even if still listed. */
  readonly deviceNames: string[];
  /** MIDI outputs the app can play its notes on (Settings → MIDI keyboard). */
  readonly outputNames: string[];
  /** The output called `name`; with no name, the one belonging to the connected keyboard. */
  output(name?: string): MidiSink | null;
}

export function webMidiSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
}

/**
 * True when a key on a MIDI keyboard may bring back sound on this device that iPadOS or the browser
 * held up, without a tap. In the iPad app always: its web view lets audio start without a gesture
 * (Capacitor sets no media types requiring user action), and a learner playing only the keyboard may
 * never touch the screen. In a browser only with Web MIDI and once the page has been used, as the
 * keyboard that connects by itself (P6-19); Safari has no Web MIDI, so never there.
 */
export function midiKeyMayResumeSound(env: {
  native: boolean;
  webMidi: boolean;
  hasBeenActive: boolean;
}): boolean {
  return env.native || (env.webMidi && env.hasBeenActive);
}

/** Ports that are there now. Chrome and Firefox may keep an unplugged port listed as disconnected. */
function connected<P extends MIDIPort>(ports: Iterable<P>): P[] {
  return [...ports].filter((p) => p.state !== 'disconnected');
}

/** True when a MIDI keyboard can be used: CoreMIDI in the iPad app, Web MIDI in a browser. */
export function midiSupported(): boolean {
  return nativeMidiAvailable() || webMidiSupported();
}

export type MidiUnavailable = 'apple-mobile' | 'safari' | 'insecure' | 'other';

/**
 * Why this browser cannot reach a MIDI keyboard, so the screen can say what to do instead. Pure on
 * its inputs, for tests: Safari (macOS and every iOS/iPadOS browser) has no Web MIDI at all;
 * Firefox and Chrome hide it on pages that are not https or localhost.
 */
export function midiUnavailableReason(env: {
  userAgent: string;
  maxTouchPoints: number;
  secure: boolean;
}): MidiUnavailable {
  const ua = env.userAgent;
  const appleMobile =
    /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && env.maxTouchPoints > 1);
  if (appleMobile) return 'apple-mobile';
  const safari = /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\/|OPR\/|Firefox\//.test(ua);
  if (safari) return 'safari';
  if (!env.secure) return 'insecure';
  return 'other';
}

/** What to tell the learner when MIDI is not available here. */
export function midiUnavailableMessage(reason: MidiUnavailable): string {
  switch (reason) {
    case 'apple-mobile':
      return t(
        'Web pages on iPad and iPhone cannot read MIDI keyboards: Safari and every other browser there use Apple’s WebKit engine, which has no Web MIDI. App Store apps such as Flowkey use Apple’s CoreMIDI instead, and so does the OpenTiles iPad app. In the browser, use the microphone: it listens to your piano. Many digital pianos also work as a USB audio interface: plugged in, they play the iPad’s sound, the app’s notes included, through their own speakers.',
      );
    case 'safari':
      return t(
        'Safari cannot read MIDI keyboards: its WebKit engine has no Web MIDI (native apps use Apple’s CoreMIDI instead). Open OpenTiles in Chrome, Edge or Firefox on this Mac, or use the microphone.',
      );
    case 'insecure':
      return t(
        'MIDI keyboards only work on a secure page. Open OpenTiles over https, or as localhost on this computer.',
      );
    default:
      return t(
        'This browser cannot connect to MIDI keyboards. Use Chrome, Edge or Firefox, or the microphone.',
      );
  }
}

/** What to say when MIDI access worked but no keyboard is there. */
export function noKeyboardMessage(userAgent: string): string {
  return /Firefox\//.test(userAgent)
    ? t(
        'Firefox found no MIDI keyboard. It only sees keyboards that were connected and switched on when it started: quit Firefox completely, check the keyboard is on, and open Firefox again.',
      )
    : t('No MIDI keyboard found. Connect it and switch it on; it appears here by itself.');
}

/** A plain explanation of a failed MIDI request, with what to do about it. */
export function describeMidiError(error: unknown, userAgent: string): string {
  const name = error instanceof DOMException || error instanceof Error ? error.name : '';
  const firefox = /Firefox\//.test(userAgent);
  if (name === 'SecurityError' || name === 'NotAllowedError') {
    return firefox
      ? t(
          'Firefox did not give this page access to MIDI. Firefox only sees keyboards that were connected and switched on when it started: connect the keyboard, quit Firefox completely and open it again, then click “Connect MIDI keyboard” and allow access. On a website (not localhost) Firefox also asks to add a small “site permission” add-on: accept it. If you declined before, allow MIDI again under Settings → Privacy & Security → Permissions.',
        )
      : t(
          'The browser did not allow MIDI for this site. Click the icon at the left of the address bar, allow MIDI devices (Chrome lists them under Site settings), then press Connect again.',
        );
  }
  if (name === 'NotSupportedError') {
    return t(
      'This browser cannot connect to MIDI keyboards. Use Chrome, Edge or Firefox, or the microphone.',
    );
  }
  return error instanceof Error ? t(error.message) : String(error);
}

let granted: MIDIAccess | null = null;
// Every access the browser ever handed out, kept so none of them (or their ports) is collected.
const kept: MIDIAccess[] = [];

/**
 * The page's one MIDIAccess, kept until the page closes. Firefox gives every requestMIDIAccess()
 * its own port objects but closes a device by its id when any of them is garbage-collected
 * (midirMIDIPlatformService::ScheduleClose), which silences the others; and when the last access
 * is gone it stops its MIDI service, whose CoreMIDI client on a Mac may then not be created again
 * until Firefox restarts (Apple's MIDIClientDispose note). So once access is granted every screen
 * shares it. Until then each call asks again: Chrome and Firefox show a permission prompt that is
 * easy to miss, and a request still waiting on it would never settle, so pressing Connect again
 * must show the prompt again rather than wait on the old request. A refusal is not kept either.
 */
export async function midiAccess(): Promise<MIDIAccess> {
  if (granted) return granted;
  const access = await navigator.requestMIDIAccess();
  kept.push(access);
  granted ??= access;
  return granted;
}

/**
 * True when a screen may connect the keyboard by itself, without a prompt: always in the iPad app
 * (CoreMIDI asks no permission, so every piece connects as the last one did), or access was granted
 * on this page already, or the browser says MIDI is allowed for this site. Browsers that cannot say
 * (the query throws) get the Connect button until access is granted once on the page.
 */
export async function midiAllowed(): Promise<boolean> {
  if (nativeMidiAvailable()) return true;
  if (!webMidiSupported()) return false;
  if (granted) return true;
  try {
    const status = await navigator.permissions.query({ name: 'midi' });
    return status.state === 'granted';
  } catch {
    return false;
  }
}

/**
 * Starts a MIDI input, and calls `onWaiting` if the browser has not answered after a moment: it is
 * then showing its permission prompt, and nothing happens until the learner answers it.
 */
export async function startMidiInput(
  input: MidiKeyboardInput,
  onWaiting: () => void,
  delayMs = 800,
): Promise<void> {
  const timer = setTimeout(onWaiting, delayMs);
  try {
    await input.start();
  } finally {
    clearTimeout(timer);
  }
}

/** Where to find the browser's MIDI permission prompt, for while a request is waiting on it. */
export function midiWaitingMessage(userAgent: string): string {
  return /Firefox\//.test(userAgent)
    ? t(
        'Firefox is asking whether this site may use MIDI devices (on a website it offers a small “site permission” add-on). Accept it in the box by the address bar. If you don’t see the box, click the icon at the left of the address bar.',
      )
    : t(
        'Your browser is asking whether this site may use MIDI devices. Choose Allow in the box by the address bar. If you closed it, press Connect again, or click the icon at the left of the address bar and allow MIDI devices.',
      );
}

/** A Web MIDI output as the app's notes need it. */
function sinkFor(port: MIDIOutput): MidiSink {
  return {
    send: (data, timestamp) => {
      try {
        port.send(data, timestamp);
      } catch {
        // Unplugged or switched off: the browser throws, and the screen moves the notes to this
        // device as soon as it reports the change. Throwing here would stop the drawing loop.
      }
    },
    // Only where the browser has it (Firefox; not Chrome or Edge): without it the session
    // schedules MIDI notes less far ahead.
    ...(typeof (port as MIDIOutput & { clear?: unknown }).clear === 'function'
      ? { clear: () => (port as MIDIOutput & { clear: () => void }).clear() }
      : {}),
  };
}

/** A MIDI output picked for playing on, and a way to hear when it goes away. */
export interface MidiOutputPort {
  name: string;
  sink: MidiSink;
  /** Calls `onGone` when the output is unplugged or switched off; returns the unsubscribe. */
  watch(onGone: () => void): () => void;
}

/**
 * The output to play the app's notes on, without listening to any keyboard (the Player, P6-05):
 * the one named, else the one named like a connected keyboard, else the only one. Uses the page's
 * one MIDI access, so it may show the browser's permission prompt the first time.
 */
export async function midiOutputPort(name = ''): Promise<MidiOutputPort | null> {
  if (nativeMidiAvailable()) return nativeOutputPort(name);
  if (!webMidiSupported()) return null;
  const access = await midiAccess();
  const label = (p: MIDIPort) => p.name ?? 'MIDI device';
  const outputs = connected(access.outputs.values());
  const pick = pickOutput(outputs.map(label), connected(access.inputs.values()).map(label), name);
  const port = outputs.find((o) => label(o) === pick);
  if (!port || pick === null) return null;
  return {
    name: pick,
    sink: sinkFor(port),
    watch(onGone) {
      const check = () => {
        if (port.state === 'disconnected') onGone();
      };
      access.addEventListener('statechange', check);
      return () => access.removeEventListener('statechange', check);
    },
  };
}

/** The iPad app's CoreMIDI connection for the Player's notes (P6-12), started once. */
let native: { input: NativeMidiInput; ready: Promise<void> } | null = null;

async function nativeOutputPort(name: string): Promise<MidiOutputPort | null> {
  if (!native) {
    const input = new NativeMidiInput();
    native = { input, ready: input.start() };
  }
  const { input } = native;
  try {
    await native.ready;
  } catch {
    native = null;
    return null;
  }
  const sink = input.output(name);
  const pick = pickOutput(input.outputNames, input.deviceNames, name);
  if (!sink || pick === null) return null;
  return {
    name: pick,
    sink,
    watch(onGone) {
      input.onOutputsChanged = (names) => {
        if (!names.includes(pick)) onGone();
      };
      return () => {
        input.onOutputsChanged = () => {};
      };
    },
  };
}

/** The MIDI input for this platform: CoreMIDI in the iPad app, Web MIDI everywhere else. */
export function createMidiInput(): MidiKeyboardInput {
  return nativeMidiAvailable() ? new NativeMidiInput() : new MidiInput();
}

export class MidiInput implements MidiKeyboardInput {
  readonly source = 'midi' as const;
  onNote: (event: NoteEvent) => void = () => {};
  onRelease: (pitch: number, time: number) => void = () => {};
  onKeysLost: (pitches: number[], time: number) => void = (pitches, time) => {
    for (const pitch of pitches) this.onRelease(pitch, time);
  };
  onDevicesChanged: (names: string[]) => void = () => {};
  private access: MIDIAccess | null = null;
  /** The keys down on each port (by id: two keyboards of one model share a name). */
  private readonly down = new Map<string, Set<number>>();
  // Listeners, not onmidimessage: the access and its ports are shared with every other screen.
  private readonly onMidiMessage = (e: Event) => this.onMessage(e as MIDIMessageEvent);
  private readonly onStateChange = () => this.attach();

  async start(): Promise<void> {
    if (!webMidiSupported()) throw new Error(t('This browser has no MIDI support.'));
    this.access = await midiAccess();
    this.attach();
    // A keyboard plugged in, switched on or unplugged later shows up here.
    this.access.addEventListener('statechange', this.onStateChange);
  }

  get deviceNames(): string[] {
    if (!this.access) return [];
    return connected(this.access.inputs.values()).map((i) => i.name ?? 'MIDI device');
  }

  get outputNames(): string[] {
    if (!this.access) return [];
    return connected(this.access.outputs.values()).map((o) => o.name ?? 'MIDI device');
  }

  output(name = ''): MidiSink | null {
    if (!this.access) return null;
    const outputs = connected(this.access.outputs.values());
    const pick = pickOutput(this.outputNames, this.deviceNames, name);
    const port = outputs.find((o) => (o.name ?? 'MIDI device') === pick);
    return port ? sinkFor(port) : null;
  }

  private attach(): void {
    if (!this.access) return;
    for (const input of this.access.inputs.values()) {
      // Adding the same listener again does nothing, so this only reaches new ports.
      input.addEventListener('midimessage', this.onMidiMessage);
      // A listener opens the port in Chrome; open it explicitly for other browsers. Ports are
      // never closed: in Firefox that would close the device for the whole page.
      if (input.connection !== 'open' && input.state !== 'disconnected') {
        void input.open().catch(() => {});
      }
    }
    this.letGoOfLostKeys();
    this.onDevicesChanged(this.deviceNames);
  }

  /** A keyboard unplugged with keys down sends no note-offs: its keys, and only its, are let go. */
  private letGoOfLostKeys(): void {
    if (!this.access) return;
    const here = new Set(connected(this.access.inputs.values()).map((i) => i.id));
    for (const [id, pitches] of this.down) {
      if (here.has(id)) continue;
      this.down.delete(id);
      if (pitches.size > 0) this.onKeysLost([...pitches], now());
    }
  }

  private onMessage(e: MIDIMessageEvent): void {
    const message = parseMidiMessage(e.data);
    if (!message) return;
    // Map the event's own timestamp (performance clock) onto the audio clock. A timestamp more than a
    // second away from now is on another clock (or missing): then the note happened just now.
    const localNow = performance.now() / 1000;
    const stamp = e.timeStamp / 1000;
    const time = Math.abs(localNow - stamp) < 1 ? audioTimeOf(stamp, localNow, now()) : now();
    const port = (e.currentTarget ?? e.target) as MIDIInput | null;
    const id = port?.id ?? '';
    let down = this.down.get(id);
    if (!down) this.down.set(id, (down = new Set()));
    if (message.on) {
      const { pitch, velocity } = message;
      down.add(pitch);
      this.onNote({ pitch, time, velocity, confidence: 1, source: 'midi' });
    } else {
      down.delete(message.pitch);
      this.onRelease(message.pitch, time);
    }
  }

  /** Stops listening. The access and its open ports stay for the next screen (see midiAccess). */
  stop(): void {
    if (!this.access) return;
    for (const input of this.access.inputs.values()) {
      input.removeEventListener('midimessage', this.onMidiMessage);
    }
    this.access.removeEventListener('statechange', this.onStateChange);
    this.access = null;
    this.down.clear();
  }
}
