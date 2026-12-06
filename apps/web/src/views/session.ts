// The practice controller: song + mode + inputs → state the canvas draws each frame. Plain
// TypeScript, so timing-critical work never waits for React (docs/development.md).
import {
  accompanimentBetween,
  asPlayed,
  buildPlayback,
  buildSteps,
  ChordTally,
  holdOverdueAfter,
  judgeHold,
  LiveTally,
  LoopTrainer,
  loopBeats,
  metronomeClicks,
  normaliseLoop,
  PerformanceRecorder,
  PlayAlongScorer,
  PlaybackCursor,
  polished,
  pulseAt,
  ScaleTally,
  summarise,
  Timeline,
  WaitMode,
} from '@opentiles/practice';
import type {
  HandFilter,
  HoldJudgement,
  InputSource,
  Judgement,
  LiveStats,
  LoopRange,
  LoopRunOutcome,
  NoteEvent,
  NoteResult,
  PlayedNote,
  RenderNote,
  RunSummary,
  ScaleStep,
  Step,
  TimedNote,
  TimedNoteWithLength,
} from '@opentiles/practice';
import { TempoMap } from '@opentiles/song-model';
import type { Hand, Song, SongNote } from '@opentiles/song-model';
import type { PianoSynth } from '../audio/synth';
import type { Instrument, Voice } from '../audio/instrument';

export type PracticeMode = 'wait' | 'listen' | 'play-along';

export type KeyState = 'held' | 'correct' | 'wrong';

export interface Flash {
  pitch: number;
  kind: 'correct' | 'wrong' | 'missed' | 'early' | 'late';
  until: number;
}

/**
 * A live label drawn above a key: "early" / "late" in play-along (P1-24), "hold longer" /
 * "let go" when a note was held too short or too long (P4-09).
 */
export interface TimingLabel {
  pitch: number;
  kind: 'early' | 'late' | 'short' | 'long';
  /** Played minus expected, ms (early and late only). */
  offsetMs: number;
  until: number;
}

/**
 * A note being held, for the draining hold bar above its key and the hold feedback (P4-09). Only
 * inputs that report key release make one: the microphone cannot see when a key comes up.
 */
export interface Hold {
  pitch: number;
  noteId: string;
  hand: Hand;
  /** Key down, practice clock (s). */
  start: number;
  /** Written length at the practice tempo (s). */
  length: number;
  /** Key up, once released. */
  end?: number;
  /** Set on release, when held long enough (wait mode) or too long (play-along). */
  judgement?: HoldJudgement;
}

export interface HoldStats {
  good: number;
  short: number;
  long: number;
}

/**
 * What one finished run needs for playback as played or polished (P4-09). The keys themselves
 * stay in the recorder, which still takes the key-up of the last note after the run ends.
 */
export interface RunRecording {
  mode: PracticeMode;
  /** The practised notes, timed like the recorded keys (play-along) or from 0 (wait mode). */
  expected: TimedNoteWithLength[];
  /** The other hand when it was played along, timed like `expected`. */
  accompaniment: RenderNote[];
}

/** One finished run of a looped section (P2-08). */
export interface LoopRunReport extends LoopRunOutcome {
  mode: PracticeMode;
  accuracy: number;
  wrong: number;
  missed: number;
  /** The tempo the run was played at. */
  playedTempo: number;
  seconds: number;
}

/** How long the audio clock may stand still before the steady clock holds the picture (s): longer than
 * a Bluetooth buffer step, shorter than the 0.08 s it would otherwise run ahead before snapping back. */
const STEADY_HOLD = 0.075;

/**
 * A clock for drawing. `AudioContext.currentTime` advances in steps of a whole audio buffer (several
 * milliseconds, more on Bluetooth and Safari), so a frame that reads it sees uneven jumps and the
 * falling notes judder. This one runs on the display's own timer and is nudged toward the audio
 * clock, so it never drifts from the sound but never steps either.
 */
export function steadyClock(
  real: () => number,
  perf: () => number = () => performance.now() / 1000,
): () => number {
  let anchorReal = 0;
  let anchorPerf = 0;
  let last = -Infinity;
  let ready = false;
  /** The audio clock's last value, when it took it (page s), and whether the picture is held. */
  let seenReal = Number.NaN;
  let seenSince = 0;
  let holding = false;
  return () => {
    const r = real();
    const p = perf();
    if (!ready) {
      anchorReal = r;
      anchorPerf = p;
      ready = true;
    }
    if (r !== seenReal) {
      seenReal = r;
      seenSince = p;
      if (holding) {
        // The sound goes on: start again from it, without stepping back from the held picture.
        holding = false;
        anchorReal = r;
        anchorPerf = p;
        last = Math.max(last, r);
        return last;
      }
    } else if (p - seenSince > STEADY_HOLD && Number.isFinite(last)) {
      // The audio clock stands still (iPadOS interrupted the sound, or a route change stalled it):
      // the picture waits with it instead of running ahead and snapping back again and again.
      holding = true;
      return last;
    }
    const predicted = anchorReal + (p - anchorPerf);
    const error = r - predicted;
    if (Math.abs(error) > 0.08) {
      anchorReal = r;
      anchorPerf = p;
      last = r;
      return r;
    }
    anchorReal += error * 0.04;
    last = Math.max(last, anchorReal + (p - anchorPerf));
    return last;
  };
}

/** Plays a metronome click at `when` on the audio clock. */
export type ClickOutput = (when: number, accent: boolean) => void;

export interface SessionStatus {
  mode: PracticeMode;
  playing: boolean;
  finished: boolean;
  stepIndex: number;
  stepCount: number;
  correct: number;
  wrong: number;
  summary: RunSummary | null;
  elapsed: number;
  loop: LoopRange | null;
  metronome: boolean;
  holds: HoldStats;
  /** True once a finished run has something to play back. */
  recorded: boolean;
  /** Perfect, good, missed and wrong notes and the streak, for the live stats strip (P5-07). */
  live: LiveStats;
  /** The big number of the count-in (3, 2, 1), or null when none is running. */
  countdown: number | null;
  /** A wait-mode run waits for a tap: its opening plays on this device, whose sound is not on yet. */
  tapToStart: boolean;
  /** A chord drill's whole chords so far (P7-03): judged, right at the first try, a minute. */
  chords: { judged: number; firstTry: number; perMinute: number } | null;
  /** A scale drill's whole scales so far (P7-18): judged, right at the first try, notes a minute. */
  scales: { judged: number; firstTry: number; perMinute: number } | null;
  /** The learner asked to see the chord or scale to play now ("Show me", P7-05). */
  revealed: boolean;
}

/** What a scale drill tells the session about each step (P7-18, ADR 0024). */
export interface ScaleDrillSteps {
  steps: ScaleStep[];
  /** The tonic's pitch class per step, for the tonic-only hint. */
  tonics: number[];
  /** Seconds two hands may be apart at a tempo and still count as together. */
  spread: number;
}

/** What a chord drill tells the session about each step (P7-03, ADR 0022). */
export interface ChordDrillSteps {
  /** The chord's kind (`pitchClass.quality`) per step, for the statistics. */
  kinds: string[];
  /** The root's pitch class per step, for the root-only hint and the causes of a miss. */
  roots: number[];
  /** Seconds a chord's notes may spread at a tempo and still count as together. */
  spread: number;
}

const LEAD_IN = 1.5;
/** The count-in before a run the learner plays, with a big 3, 2, 1 (seconds; P6-20). */
export const COUNTDOWN = 3;
/** How far ahead notes and clicks are handed to the instrument; it may ask for less (lookAhead). */
const SCHEDULE_AHEAD = 0.3;
/** Pause between the end of a looped section and its next run in wait mode (seconds). */
const LOOP_PAUSE = 0.6;
/** Seconds after a run ends before the display goes back to the start. */
const HOME_AFTER_SECONDS = 1.2;

/**
 * How long the glide back to the start takes: longer for a longer way back, but never so long that
 * the learner waits for it (seconds).
 */
export function homeSeconds(beats: number): number {
  return Math.min(1.4, 0.6 + 0.008 * Math.abs(beats));
}

/** Slow out of the end, steady through the middle, slow into the start: as a hand would drag it. */
function easeInOut(k: number): number {
  return 0.5 - 0.5 * Math.cos(Math.PI * k);
}

/** How long a judged hold bar stays on screen after it ends (seconds). */
const HOLD_FADE = 0.4;
/** A step back of the practice clock larger than this is the switch to the audio clock (seconds). */
const CLOCK_SWITCH = 0.5;
/**
 * How long the practice clock may stand still before the screen stops waiting for it (seconds).
 * The audio clock moves in buffer-sized steps, so a frame or two without a step is normal; longer
 * means iPadOS interrupted the sound or a route change stalled it.
 */
const STILL_AFTER = 0.15;

export class PracticeSession {
  readonly tempoMap: TempoMap;
  private songValue: Song;
  mode: PracticeMode = 'wait';
  hands: HandFilter = 'both';
  tempo = 1;
  private accompanyValue = true;
  /** Play a sound for notes from inputs that make none themselves (touch). */
  soundForTouch = true;
  /**
   * Count in before each run the learner plays (P6-20): three seconds with a big 3, 2, 1 while the
   * first notes fall into place, then the piece starts by itself. In wait mode the other hand's
   * opening plays in time, and the run waits at the learner's first note. Off for drills.
   */
  countIn = false;
  /** True when the app's notes can be heard: sound on this device has started, or a keyboard plays. */
  soundReady: () => boolean = () => true;
  /**
   * True while this device's sound had started and is held up (iPadOS interrupted or suspended
   * it, `soundPaused()`). Clicks, which always sound on this device, are dropped meanwhile instead
   * of queuing up to sound together when it comes back (P5-09); the notes played are still judged.
   */
  soundHeld: () => boolean = () => false;
  /**
   * How much the screen gives away (P5-05): falling notes and the keys to press (`full`), the keys
   * only (`keys`), or nothing but the score (`none`, for sight-reading drills).
   */
  guide: 'full' | 'keys' | 'none' = 'full';
  /**
   * A chord drill (P7-03): each step is also judged as a whole chord, by `chords`. Null for pieces
   * and sight-reading.
   */
  chordDrill: ChordDrillSteps | null = null;
  readonly chords = new ChordTally();
  private scaleDrillValue: ScaleDrillSteps | null = null;
  /** A scale drill's scales, each judged as a run (P7-18). */
  readonly scales = new ScaleTally();
  /** Which keys to press light up (P7-06): all of them, the root or tonic only, or none. */
  keyHint: 'all' | 'root' | 'none' = 'all';
  /**
   * Judge how long notes are held (P4-09). Off in chord drills: a chord is a whole note to find,
   * not to hold for four beats, and "hold longer" on every chord was noise.
   */
  judgeHolds = true;
  /** Notes not played yet stay hidden on the score ("Name only", P7-05). */
  hideAhead = false;
  /** The wait-mode steps the learner asked to see ("Show me"), first to last; -1 for none. */
  revealed = -1;
  revealedTo = -1;
  private chordResults = new Map<number, NoteResult[]>();
  private chordWrongs = new Map<number, number[]>();
  private chordStepOf: Map<string, number> | null = null;
  /**
   * Plays the notes of a MIDI keyboard on this device too (Settings → MIDI keyboard), for keyboards
   * with no speakers or for headphones on the computer. Null: the keyboard's own sound only.
   */
  midiEcho: Instrument | null = null;
  private echoVoices = new Map<number, Voice>();
  /** Where each key still down came from, so one input's keys can be let go alone. */
  private readonly keySources = new Map<number, InputSource>();

  steps: Step[] = [];
  wait: WaitMode;
  /** Beat shown at the now-line. */
  beat = 0;
  readonly keys = new Map<number, KeyState>();
  flashes: Flash[] = [];
  /**
   * When each key was last struck (clock time): by the learner, or by the piece itself in listen
   * and play-along. The keyboard dips the key for a moment, so a repeated note shows as a new press
   * even while the key stays lit.
   */
  readonly strikes = new Map<number, number>();
  /** Glide back to the start after a run instead of jumping there (off under Reduce motion). */
  glideHome = true;
  /** Note ids already played correctly in this run (drawn differently). */
  readonly done = new Set<string>();
  /** Play-along judgements of this run by note id, for live colours (P1-24). */
  readonly judged = new Map<string, Judgement>();
  labels: TimingLabel[] = [];
  /** Metronome during listen and play-along, and a steady click in wait mode (P1-13). */
  metronome = false;
  /** Measured input latency per source, seconds (P1-19, P1-20). */
  latency: Partial<Record<InputSource, number>> = {};
  /** The looped bars, if any (P2-08). */
  loop: LoopRange | null = null;
  readonly loopTrainer = new LoopTrainer();
  /**
   * Per-note feedback for the score views: `wrong` when a wrong key was played while the note was
   * expected (wait mode) or the note was missed (play-along); it stays red for the rest of the run.
   */
  readonly marks = new Map<string, 'correct' | 'wrong'>();
  /** Notes being held (and judged holds fading out), by pitch (P4-09). */
  readonly holds = new Map<number, Hold>();
  holdStats: HoldStats = { good: 0, short: 0, long: 0 };
  /** Every key of the current run, down and up (P4-09). */
  readonly recorder = new PerformanceRecorder();
  /** The last finished run, for playback; null until one finishes. */
  recording: RunRecording | null = null;
  private readonly tally = new LiveTally();
  /** A wrong key was played while the current wait-mode step was expected. */
  private stepHadWrong = false;
  /** Clock time of the last note from any input; 0 before the first (keeps the screen on, P5-02). */
  lastInputAt = 0;

  private timeline: Timeline | null = null;
  private scorer: PlayAlongScorer | null = null;
  /** How notes without a velocity of their own are played (P6-11, Settings). */
  touch: 'natural' | 'even' = 'natural';
  /** The notes this run plays (Listen, or the other hand in play-along; P6-03). */
  private playback: PlaybackCursor | null = null;
  private startedAt = 0;
  private finishedAt = 0;
  /** After a run the display went back to the start (the notes, cursor and score all follow `beat`). */
  private homed = false;
  /**
   * The glide back to the start after a run, as dragging the score there would look: `beat` moves,
   * and the score, the cursor and the falling notes follow it. Null when not gliding.
   */
  private homing: { from: number; to: number; at: number; seconds: number } | null = null;
  /** Start times of the notes in the learner's hands for this listen or play-along run, in order. */
  private cues: { pitch: number; time: number }[] = [];
  private cued = 0;
  /**
   * True while the learner drags the score (P4-18): the position follows the drag exactly, and wait
   * mode does not pull it to its step until the drag ends.
   */
  scrubbing = false;
  private summary: RunSummary | null = null;
  private lastStatus = '';
  private endBeat = 0;
  private clickOut: ClickOutput | null = null;
  private clicks: { time: number; accent: boolean }[] = [];
  private clicked = 0;
  private waitClick: { next: number; count: number } | null = null;
  private loopRestartAt = 0;
  private runStartedAt = 0;
  private readonly loopListeners = new Set<(r: LoopRunReport) => void>();

  /** UI listeners: called when something the controls show has changed. */
  onStatus: (s: SessionStatus) => void = () => {};
  /** Called with the pitches the microphone should listen for. */
  onExpected: (pitches: number[]) => void = () => {};
  /** Called when a run ends with its summary. */
  onFinish: (s: RunSummary, seconds: number) => void = () => {};
  /** Called when the session changes the tempo itself (automatic loop speed-up). */
  onTempo: (factor: number) => void = () => {};

  private lastFramePerf = 0;
  /** The practice clock at the last frame, and the page's clock (s) when it last moved. */
  private frameClock = Number.NaN;
  private clockMovedAt = 0;
  /** How much of the current stand-still the screen has already caught up with (s). */
  private stillAged = 0;
  /** Page seconds the practice clock has stood still in all, so holds can count them. */
  private stood = 0;
  /** `stood` when each open hold began. */
  private readonly holdStood = new WeakMap<Hold, number>();
  private readonly display: () => number;
  /** The wait-mode count-in and the other hand's opening, up to the learner's first step. */
  private lead: { timeline: Timeline; playback: PlaybackCursor; untilBeat: number } | null = null;
  /** A wait-mode count-in is due but waits for sound (see `tapToStart`). */
  private leadPending = false;
  /** The practice clock's last reading, to notice it switching (see `time`). */
  private lastClock = -Infinity;
  /** `clockSwitches` at the last reading. */
  private lastSwitches = Number.NaN;

  /**
   * `clockSwitches` counts the practice clock's switches to another clock (`clockSwitches()` in
   * audio/context.ts); without it only a step back larger than `CLOCK_SWITCH` counts as one.
   */
  constructor(
    song: Song,
    private readonly clock: () => number,
    private synth: PianoSynth | null = null,
    private readonly clockSwitches: () => number = () => 0,
  ) {
    this.songValue = song;
    this.display = steadyClock(clock);
    this.tempoMap = new TempoMap(song.tempos);
    this.wait = new WaitMode([]);
    this.rebuild();
  }

  get song(): Song {
    return this.songValue;
  }

  /**
   * The practice clock. It runs on the page's clock until sound starts and on the audio clock from
   * then on, which steps back to near zero. In wait mode on a MIDI keyboard that can happen mid-run
   * (the keyboard needs no tap), so the times kept so far move with it: lit keys go out, holds and
   * the run's length stay right.
   */
  private time(): number {
    const t = this.clock();
    const last = this.lastClock;
    const switches = this.clockSwitches();
    const switched = switches !== this.lastSwitches && Number.isFinite(last) && t !== last;
    this.lastClock = t;
    this.lastSwitches = switches;
    if (switched || t < last - CLOCK_SWITCH) this.moveTimes(t - last, t);
    return t;
  }

  private moveTimes(by: number, t: number): void {
    // A listen or play-along run is scheduled on the old clock; it stops and starts again on Play.
    if (this.timeline) this.stop();
    const lead = this.lead;
    if (lead) {
      // The count-in goes on where it was, without playing its notes again.
      const old = lead.timeline;
      lead.timeline = new Timeline(this.song, old.factor, old.startTime + by, old.startBeat);
      lead.playback.seek(lead.playback.secondsAt(t - by), t);
    }
    const move = (at: number) => (at ? at + by : 0);
    this.startedAt = move(this.startedAt);
    this.finishedAt = move(this.finishedAt);
    this.runStartedAt = move(this.runStartedAt);
    this.lastInputAt = move(this.lastInputAt);
    this.loopRestartAt = move(this.loopRestartAt);
    if (this.homing) this.homing.at += by;
    if (this.waitClick) this.waitClick.next += by;
    for (const f of this.flashes) f.until += by;
    for (const l of this.labels) l.until += by;
    for (const [pitch, at] of this.strikes) this.strikes.set(pitch, at + by);
    for (const h of this.holds.values()) {
      h.start += by;
      if (h.end !== undefined) h.end += by;
    }
    this.recorder.shift(by);
  }

  /**
   * Swaps in the same piece with other pitches or fingers: fitted to the learner's keyboard
   * (P4-07) or with suggested fingering (P4-08). Bars and tempos must be unchanged; the run
   * restarts.
   */
  setSong(song: Song): void {
    if (song === this.songValue) return;
    this.songValue = song;
    this.rebuild();
  }

  /** What the session plays through: this device, the MIDI keyboard or both (Settings). */
  get instrument(): Instrument | null {
    return this.synth;
  }

  setSynth(s: PianoSynth | null): void {
    this.synth = s;
  }

  /** Where metronome and count-in clicks go; the piano's own click when unset. */
  setClickOutput(out: ClickOutput | null): void {
    this.clickOut = out;
  }

  /** Subscribes to finished loop runs; returns the unsubscribe function. */
  addLoopListener(fn: (r: LoopRunReport) => void): () => void {
    this.loopListeners.add(fn);
    return () => {
      this.loopListeners.delete(fn);
    };
  }

  private click(when: number, accent: boolean): void {
    if (this.soundHeld()) return;
    if (this.clickOut) this.clickOut(when, accent);
    else this.synth?.click(when, accent);
  }

  /** True from the moment a run finishes until the next one starts or the piece is rebuilt. */
  get runEnded(): boolean {
    return this.finishedAt > 0;
  }

  /** After a run, once the position has started back to the start (gliding or there already). */
  get returning(): boolean {
    return this.finishedAt > 0 && this.homed;
  }

  /** Where a run starts and where the position goes back to after one. */
  get homeBeat(): number {
    return this.loopSpan?.fromBeat ?? this.steps[0]?.beat ?? 0;
  }

  get playing(): boolean {
    return this.timeline !== null;
  }

  status(): SessionStatus {
    const stats = this.wait.stats;
    const judged = this.scorer?.results ?? [];
    return {
      mode: this.mode,
      playing: this.playing,
      finished:
        this.loop === null && (this.mode === 'wait' ? this.wait.finished : this.summary !== null),
      stepIndex: this.wait.index,
      stepCount: this.steps.length,
      correct:
        this.mode === 'wait'
          ? stats.correct
          : judged.filter((r) => r.judgement !== 'missed').length,
      wrong: this.mode === 'wait' ? stats.wrong : (this.scorer?.extras.length ?? 0),
      summary: this.summary,
      elapsed: this.startedAt ? (this.finishedAt || this.time()) - this.startedAt : 0,
      loop: this.loop,
      metronome: this.metronome,
      holds: { ...this.holdStats },
      recorded: this.recording !== null && this.recorder.notes.length > 0,
      live: { ...this.tally.stats },
      countdown: this.countdownNumber(),
      tapToStart: this.leadPending,
      chords: this.chordDrill ? this.chordStatus() : null,
      scales: this.scaleDrill ? this.scaleStatus() : null,
      revealed:
        this.mode === 'wait' &&
        this.revealed >= 0 &&
        this.wait.index >= this.revealed &&
        this.wait.index <= this.revealedTo,
    };
  }

  private chordStatus(): SessionStatus['chords'] {
    const s = this.chords.summary();
    return { judged: s.chords, firstTry: s.firstTry, perMinute: s.perMinute };
  }

  private scaleStatus(): SessionStatus['scales'] {
    const s = this.scales.summary();
    return { judged: s.scales, firstTry: s.firstTry, perMinute: s.notesPerMinute };
  }

  /** A scale drill (P7-18): each run of steps is also judged as a whole scale. Null otherwise. */
  get scaleDrill(): ScaleDrillSteps | null {
    return this.scaleDrillValue;
  }

  set scaleDrill(info: ScaleDrillSteps | null) {
    this.scaleDrillValue = info;
    this.scales.setSteps(info?.steps ?? []);
  }

  /** Clears the chord and scale judging for a new run. */
  private resetChords(): void {
    this.chords.reset();
    this.scales.reset();
    this.chordResults.clear();
    this.chordWrongs.clear();
    this.chordStepOf = null;
    this.revealed = -1;
    this.revealedTo = -1;
  }

  /** The step a note belongs to, by its id. */
  private chordStepIndex(id: string): number | undefined {
    this.chordStepOf ??= new Map(
      this.steps.flatMap((s, i) => s.notes.map((n) => [n.id, i] as const)),
    );
    return this.chordStepOf.get(id);
  }

  private startChord(index: number, step: Step, t: number): void {
    const info = this.chordDrill;
    if (!info) return;
    this.chords.start(index, info.kinds[index] ?? '', step.pitches, t, info.roots[index]);
  }

  /**
   * "Show me" (P7-05): the chord to play now is shown on the score and counts as a miss. Wait mode
   * only; at a tempo the chord goes by anyway.
   */
  revealChord(): void {
    const step = this.wait.current;
    if (!this.chordDrill || this.mode !== 'wait' || !step) return;
    if (!this.chords.active) this.startChord(this.wait.index, step, this.time());
    this.chords.reveal();
    this.revealed = this.wait.index;
    this.revealedTo = this.wait.index;
    this.emitStatus();
  }

  /**
   * "Show me" in a scale drill (P7-20): the rest of the scale to play now is shown on the score and
   * the scale counts as a miss. Wait mode only.
   */
  revealScale(): void {
    const info = this.scaleDrill;
    const index = this.wait.index;
    const scale = info?.steps[index]?.scale;
    if (!info || this.mode !== 'wait' || scale === undefined) return;
    this.scales.reveal(index);
    let last = index;
    while (info.steps[last + 1]?.scale === scale) last += 1;
    this.revealed = index;
    this.revealedTo = last;
    this.emitStatus();
  }

  /**
   * A play-along result for a chord or scale drill's note: the chord, or the scale's step, is judged
   * once all its notes are.
   */
  private chordNote(r: NoteResult): void {
    const info = this.chordDrill;
    const scales = this.scaleDrill;
    const i = info || scales ? this.chordStepIndex(r.note.id) : undefined;
    if (i === undefined) return;
    const list = this.chordResults.get(i) ?? [];
    list.push(r);
    this.chordResults.set(i, list);
    if (list.length !== this.steps[i]?.notes.length) return;
    if (scales) {
      this.scales.judged(i, list, this.chordWrongs.get(i) ?? [], scales.spread);
    } else if (info) {
      this.chords.judged(
        i,
        info.kinds[i] ?? '',
        list,
        this.chordWrongs.get(i) ?? [],
        info.spread,
        info.roots[i],
      );
    }
  }

  /** A key outside every chord (or scale note) at a tempo: it counts against the nearest in time. */
  private chordExtra(pitch: number, t: number): void {
    const tl = this.timeline;
    if ((!this.chordDrill && !this.scaleDrill) || !tl) return;
    let best = -1;
    let distance = Infinity;
    for (const [i, s] of this.steps.entries()) {
      const d = Math.abs(tl.timeOf(s.beat) - t);
      if (d < distance) {
        best = i;
        distance = d;
      }
    }
    if (
      best < 0 ||
      (this.chordResults.get(best)?.length ?? 0) >= (this.steps[best]?.notes.length ?? 0)
    )
      return;
    this.chordWrongs.set(best, [...(this.chordWrongs.get(best) ?? []), pitch]);
  }

  /** The keys to light up: the notes expected now, as `guide` and `keyHint` allow (P7-06). */
  litNotes(): SongNote[] {
    if (this.guide === 'none' || this.keyHint === 'none') return [];
    const notes = this.expectedNotes();
    const roots = this.chordDrill?.roots ?? this.scaleDrill?.tonics;
    if (this.keyHint !== 'root' || !roots) return notes;
    return notes.filter((n) => {
      const i = this.chordStepIndex(n.id);
      return i !== undefined && ((n.pitch % 12) + 12) % 12 === roots[i];
    });
  }

  private countdownNumber(): number | null {
    const tl =
      this.lead?.timeline ?? (this.countIn && this.mode === 'play-along' ? this.timeline : null);
    if (!tl) return null;
    const left = tl.startTime - this.time();
    return left > 0 ? Math.min(COUNTDOWN, Math.ceil(left)) : null;
  }

  private emitStatus(): void {
    const s = this.status();
    const key = JSON.stringify({ ...s, elapsed: Math.floor(s.elapsed) });
    if (key !== this.lastStatus) {
      this.lastStatus = key;
      this.onStatus(s);
    }
  }

  /** Rebuilds steps for the current hands and loop and restarts from the beginning. */
  rebuild(): void {
    this.stop();
    const span = this.loopSpan;
    this.steps = buildSteps(this.song, this.hands, span ?? {});
    this.wait = new WaitMode(this.steps);
    this.wait.onStep = (step) => this.onStep(step);
    this.done.clear();
    this.judged.clear();
    this.labels = [];
    this.marks.clear();
    this.keys.clear();
    this.flashes = [];
    this.strikes.clear();
    this.resetRun();
    this.tally.reset();
    this.resetChords();
    this.stepHadWrong = false;
    this.summary = null;
    this.startedAt = 0;
    this.finishedAt = 0;
    this.homed = false;
    this.homing = null;
    this.runStartedAt = 0;
    this.loopRestartAt = 0;
    this.waitClick = null;
    this.beat = this.steps[0]?.beat ?? span?.fromBeat ?? 0;
    this.onExpected(this.steps[0]?.pitches ?? []);
    this.lead = null;
    this.leadPending = this.countIn && this.mode === 'wait' && this.steps.length > 0;
    this.startCountIn();
    this.emitStatus();
  }

  /**
   * Where a run starts: the learner's first note, or earlier when another note plays before it (the
   * other hand's opening, or anything in Listen).
   */
  private openingBeat(first: number): number {
    const playsAll = this.mode === 'listen';
    const playsOther = this.accompany && this.hands !== 'both';
    if (!playsAll && !playsOther) return first;
    const from = this.loopSpan?.fromBeat ?? -Infinity;
    let opening = first;
    for (const n of this.song.notes) {
      if (n.startBeat >= from - 1e-6 && n.startBeat < opening) opening = n.startBeat;
    }
    return opening;
  }

  /**
   * Starts a due wait-mode count-in (P6-20). One whose opening would play on this device waits
   * while that device has no sound, so nothing plays unheard: the screen asks for a tap, and the
   * page calls this again once sound has started. Playing the first step starts the run at once.
   */
  startCountIn(): void {
    const first = this.steps[this.wait.index];
    if (!this.leadPending || !first || this.wait.index > 0) {
      this.leadPending = false;
      return;
    }
    const from = this.openingBeat(first.beat);
    const events =
      from < first.beat
        ? buildPlayback(this.song, {
            hands: this.hands,
            accompany: true,
            fromBeat: from,
            toBeat: first.beat,
            pedals: false,
            touch: this.touch,
          })
        : [];
    const t = this.time();
    const tl = new Timeline(this.song, this.tempo, t + COUNTDOWN, from);
    if (events.length > 0 && !this.soundReady()) {
      // The picture the count-in will start from: the first notes three seconds away.
      this.beat = tl.beatAt(t);
      this.emitStatus();
      return;
    }
    this.leadPending = false;
    this.lead = {
      timeline: tl,
      playback: new PlaybackCursor(
        events,
        { time: tl.startTime, seconds: tl.tempo.beatToSeconds(from) },
        tl.factor,
      ),
      untilBeat: first.beat,
    };
    this.beat = tl.beatAt(t);
    this.waitClick = null;
    if (this.metronome) this.countInClicks(t, t + COUNTDOWN, from);
    this.emitStatus();
  }

  /** Up to four clicks on the beats before `start`, the last one accented. */
  private countInClicks(t: number, start: number, fromBeat: number): void {
    const beatSec = this.tempoMap.secondsPerBeatAt(fromBeat) / this.tempo;
    for (let k = 1; k <= 4; k++) {
      const when = start - k * beatSec;
      if (when > t) this.click(when, k === 4);
    }
  }

  setMode(mode: PracticeMode): void {
    this.mode = mode;
    this.rebuild();
  }

  setHands(hands: HandFilter): void {
    this.hands = hands;
    this.rebuild();
  }

  /** True when a step played in wait mode also plays the other hand. */
  get playsOtherHand(): boolean {
    return this.mode === 'wait' && this.accompany && this.hands !== 'both';
  }

  /** Play the other hand when practising one: in wait mode step by step, in play-along in time. */
  get accompany(): boolean {
    return this.accompanyValue;
  }

  /** A play-along run takes the change at once: the other hand joins or stops from where it is. */
  set accompany(on: boolean) {
    if (on === this.accompanyValue) return;
    this.accompanyValue = on;
    const tl = this.timeline;
    if (!tl || this.mode !== 'play-along') return;
    const cursor = this.playbackFor(tl);
    const t = this.time();
    cursor.seek(cursor.secondsAt(t), t);
    this.playback = cursor;
  }

  setTempo(factor: number): void {
    this.tempo = factor;
    this.waitClick = null;
    if (this.playing) this.start();
  }

  /** Loops a range of bars, or goes back to the whole piece with `null`. */
  setLoop(range: LoopRange | null): void {
    const wasPlaying = this.playing;
    this.loop = range ? normaliseLoop(this.song, range.fromMeasure, range.toMeasure) : null;
    this.loopTrainer.reset();
    this.rebuild();
    if (wasPlaying) this.start();
  }

  /** The beats the loop covers, `[fromBeat, toBeat)`. */
  get loopSpan(): { fromBeat: number; toBeat: number } | null {
    return this.loop ? loopBeats(this.song, this.loop) : null;
  }

  /** Raise the tempo by 5 % after every clean loop run, up to 100 % (P2-08). */
  get autoTempo(): boolean {
    return this.loopTrainer.options.autoTempo ?? false;
  }

  set autoTempo(on: boolean) {
    this.loopTrainer.options = { ...this.loopTrainer.options, autoTempo: on };
  }

  setMetronome(on: boolean): void {
    this.metronome = on;
    this.waitClick = null;
    const tl = this.timeline;
    if (tl) {
      const t = this.time();
      this.clicks = on ? this.clickTimes(tl, Math.max(tl.beatAt(t), tl.startBeat)) : [];
      this.clicked = 0;
    }
    this.emitStatus();
  }

  private clickTimes(tl: Timeline, fromBeat: number): { time: number; accent: boolean }[] {
    return metronomeClicks(this.song, fromBeat, this.endBeat).map((c) => ({
      time: tl.timeOf(c.beat),
      accent: c.accent,
    }));
  }

  private noteIndex: Map<string, SongNote> | null = null;

  private onStep(step: Step | undefined): void {
    this.onExpected(step?.pitches ?? []);
    if (!step && this.mode === 'wait') {
      if (this.loop) this.finishWaitLoop();
      else this.finishWait();
    }
  }

  /** Expected pitches right now (for the keyboard highlight). */
  expected(): number[] {
    return this.expectedNotes().map((n) => n.pitch);
  }

  /** Notes expected right now: the keys to light up and the fingers to show on them (P4-08). */
  expectedNotes(): SongNote[] {
    if (this.mode === 'wait') {
      const remaining = new Set(this.wait.remaining);
      return (this.wait.current?.notes ?? []).filter((n) => remaining.has(n.pitch));
    }
    const tl = this.timeline;
    if (!tl) return [];
    const t = this.time();
    return this.song.notes.filter((n) => {
      if (!this.inHands(n)) return false;
      const nt = tl.timeOf(n.startBeat);
      return nt <= t + 0.05 && nt + this.secondsFor(n) >= t;
    });
  }

  inHands(n: SongNote): boolean {
    return this.hands === 'both' || n.hand === this.hands;
  }

  private secondsFor(n: SongNote): number {
    const sec =
      this.tempoMap.beatToSeconds(n.startBeat + n.durationBeats) -
      this.tempoMap.beatToSeconds(n.startBeat);
    return sec / this.tempo;
  }

  // --- Input ---------------------------------------------------------------------------------

  input(e: NoteEvent): void {
    const t = this.time();
    this.lastInputAt = t;
    if (e.source === 'touch' && this.soundForTouch && this.synth) {
      this.synth.play(e.pitch, t, 0.6, e.velocity ?? 90);
    }
    if ((e.source === 'midi' || e.source === 'native-midi') && this.midiEcho) {
      this.echoVoices.get(e.pitch)?.stop(t);
      this.echoVoices.set(e.pitch, this.midiEcho.noteOn(e.pitch, e.velocity ?? 90, t));
    }
    if (!this.startedAt) this.startedAt = t;
    if (!this.runStartedAt) this.runStartedAt = t;
    this.keySources.set(e.pitch, e.source);
    const setKey = (state: KeyState) => {
      // Microphone inputs report onsets without note-off releases, so never keep them in `keys`.
      if (e.source !== 'microphone') this.keys.set(e.pitch, state);
    };
    setKey('held');
    this.strikes.set(e.pitch, t);
    if (this.recordingKeys()) {
      this.recorder.noteOn({ ...e, time: e.time - (this.latency[e.source] ?? 0) });
    }
    if (this.mode === 'wait') {
      const before = this.wait.current;
      // A chord drill's chord is timed from the first key of the run, then from the last chord.
      if (this.chordDrill && before && !this.chords.active) {
        this.startChord(this.wait.index, before, t);
      }
      // The chord (or the scale's note) is complete before wait mode moves on, which ends the run
      // after the last one.
      const remaining = this.wait.remaining;
      const completes = remaining.length === 1 && remaining[0] === e.pitch;
      if (this.chordDrill && completes) this.chords.complete(t);
      if (this.scaleDrill && completes && before) this.scales.played(before.index, t);
      const out = this.wait.handle(e);
      if (out.kind === 'correct') {
        setKey('correct');
        this.flash(e.pitch, 'correct', t);
        this.tally.right(this.stepHadWrong ? 'good' : 'perfect');
        if (out.completed) this.stepHadWrong = false;
        for (const n of before?.notes ?? []) {
          if (n.pitch !== e.pitch) continue;
          if (!this.done.has(n.id)) this.startHold(n, e);
          this.done.add(n.id);
          if (!this.marks.has(n.id)) this.marks.set(n.id, 'correct');
        }
        if (out.completed && before) {
          // Played before the count-in ended: the run is under way.
          this.lead = null;
          this.leadPending = false;
          this.accompanyStep(before, t);
          const next = this.wait.current;
          if (this.chordDrill && next) this.startChord(this.wait.index, next, t);
        }
      } else if (out.kind === 'wrong') {
        setKey('wrong');
        this.flash(e.pitch, 'wrong', t);
        this.tally.wrong();
        this.chords.wrong(e.pitch);
        if (this.scaleDrill) this.scales.wrong(this.wait.index, e.pitch);
        this.stepHadWrong = true;
        for (const n of before?.notes ?? [])
          if (!this.done.has(n.id)) this.marks.set(n.id, 'wrong');
      }
    } else if (this.mode === 'play-along' && this.scorer) {
      const out = this.scorer.handle(e);
      if (out.kind === 'judged') {
        const { judgement, note, offset } = out.result;
        this.judged.set(note.id, judgement);
        const written = this.noteById(note.id);
        if (written) this.startHold(written, e);
        this.marks.set(note.id, 'correct');
        this.done.add(note.id);
        this.tally.right(judgement === 'hit' ? 'perfect' : 'good');
        this.chordNote(out.result);
        if (judgement === 'early' || judgement === 'late') {
          // The right note at the wrong moment: a timing colour and a label, not the red of a
          // wrong note (P1-24).
          this.flash(e.pitch, judgement, t);
          this.labels = this.labels.filter((l) => l.pitch !== e.pitch && l.until > t);
          this.labels.push({
            pitch: e.pitch,
            kind: judgement,
            offsetMs: Math.round((offset ?? 0) * 1000),
            until: t + 0.9,
          });
        } else {
          setKey('correct');
          this.flash(e.pitch, 'correct', t);
        }
      } else {
        setKey('wrong');
        this.flash(e.pitch, 'wrong', t);
        this.tally.wrong();
        this.chordExtra(e.pitch, t);
      }
    }
    this.emitStatus();
  }

  /** A key came up; `time` is the input's own time for it (practice clock). */
  release(pitch: number, time = this.time()): void {
    this.keys.delete(pitch);
    this.keySources.delete(pitch);
    this.recorder.noteOff(pitch, time);
    this.echoVoices.get(pitch)?.stop();
    this.echoVoices.delete(pitch);
    const hold = this.holds.get(pitch);
    if (!hold || hold.end !== undefined) return;
    hold.end = Math.max(hold.start, time);
    const held = hold.end - hold.start + this.stoodFor(hold);
    if (hold.judgement) return;
    let j = judgeHold(hold.length, held);
    // In wait mode the learner sets the pace; holding on while finding the next note is fine.
    if (j === 'long' && this.mode === 'wait') j = 'good';
    this.judgeHoldAs(hold, j, this.time());
  }

  /**
   * Lets go of every key still down, as if each came up at `time`: its note-off may never come
   * (the page hidden mid-press, a MIDI keyboard unplugged or swapped), and a key that never comes
   * up would stay lit and its hold bar full for good.
   */
  releaseAll(time = this.time()): void {
    const down = new Set(this.keys.keys());
    for (const [pitch, hold] of this.holds) if (hold.end === undefined) down.add(pitch);
    for (const pitch of this.echoVoices.keys()) down.add(pitch);
    for (const pitch of down) this.release(pitch, time);
  }

  /**
   * Lets go of the keys last struck from `sources` only, as if each came up at `time`: a MIDI
   * keyboard swapped for another takes its keys with it, while keys held on the screen or the
   * computer stay down.
   */
  releaseFrom(sources: readonly InputSource[], time = this.time()): void {
    const from = new Set(sources);
    const down = [...this.keySources].filter(([, source]) => from.has(source));
    for (const [pitch] of down) this.release(pitch, time);
  }

  /** Key presses count for the run's recording while the run is on. */
  private recordingKeys(): boolean {
    return this.mode === 'wait' ? !this.wait.finished : this.mode === 'play-along' && this.playing;
  }

  private noteById(id: string): SongNote | undefined {
    this.noteIndex ??= new Map(this.song.notes.map((n) => [n.id, n]));
    return this.noteIndex.get(id);
  }

  private startHold(n: SongNote, e: NoteEvent): void {
    // The microphone hears a note start but not the key coming up.
    if (e.source === 'microphone' || !this.judgeHolds) return;
    const start = e.time - (this.latency[e.source] ?? 0);
    const hold: Hold = {
      pitch: n.pitch,
      noteId: n.id,
      hand: n.hand,
      start,
      length: this.secondsFor(n),
    };
    this.holds.set(n.pitch, hold);
    this.holdStood.set(hold, this.stood);
  }

  /**
   * How long the practice clock has stood still while `hold` was down (s), counted in wait mode
   * only: there the learner holds the key in their own time, while a listen or play-along run
   * waited for the sound, so its notes did not move on either.
   */
  private stoodFor(hold: Hold): number {
    if (this.mode !== 'wait') return 0;
    return this.stood - (this.holdStood.get(hold) ?? this.stood);
  }

  private judgeHoldAs(hold: Hold, judgement: HoldJudgement, t: number): void {
    hold.judgement = judgement;
    this.holdStats = { ...this.holdStats, [judgement]: this.holdStats[judgement] + 1 };
    if (judgement === 'good') return;
    this.labels = this.labels.filter((l) => l.pitch !== hold.pitch && l.until > t);
    this.labels.push({ pitch: hold.pitch, kind: judgement, offsetMs: 0, until: t + 1.1 });
  }

  /** Hold bars drain; a note held past its length is judged (P4-09). */
  private runHolds(t: number): void {
    for (const [pitch, hold] of this.holds) {
      if (hold.end !== undefined) {
        if (t > hold.end + HOLD_FADE) this.holds.delete(pitch);
        continue;
      }
      if (hold.judgement) continue;
      const held = t - hold.start + this.stoodFor(hold);
      if (this.mode === 'wait') {
        if (held >= hold.length) this.judgeHoldAs(hold, 'good', t);
      } else if (held > holdOverdueAfter(hold.length)) {
        this.judgeHoldAs(hold, 'long', t);
      }
    }
  }

  /** Clears what one run collects: holds, their counts and the recorded keys. */
  private resetRun(): void {
    this.holds.clear();
    this.holdStats = { good: 0, short: 0, long: 0 };
    this.recorder.clear();
    this.recording = null;
    this.noteIndex = null;
  }

  /** The last finished run as played and polished, ready for the piano (P4-09). */
  renderings(): { asPlayed: RenderNote[]; polished: RenderNote[] } | null {
    const r = this.recording;
    const t = this.time();
    // Keys still held count up to now.
    const played: PlayedNote[] = this.recorder.notes.map((p) =>
      p.end === undefined ? { ...p, end: Math.max(p.start, t) } : { ...p },
    );
    if (!r || played.length === 0) return null;
    const part = polished(r.expected, played, {
      match: r.mode === 'wait' ? 'order' : 'time',
    });
    // polished() starts at the first practised note; the other hand may start earlier.
    const first = Math.min(...r.expected.map((n) => n.time));
    const t0 = Math.min(first, ...r.accompaniment.map((n) => n.time));
    const whole = [
      ...part.map((n) => ({ ...n, time: n.time + first - t0 })),
      ...r.accompaniment.map((n) => ({ ...n, time: n.time - t0 })),
    ].sort((a, b) => a.time - b.time || a.pitch - b.pitch);
    return { asPlayed: asPlayed(played), polished: whole };
  }

  /** Keeps what playback of the finished run needs. `timeOf` maps a beat onto the run's clock. */
  private keepRecording(timeOf: (beat: number) => number, notes: SongNote[], from: number): void {
    const length = (n: SongNote) => timeOf(n.startBeat + n.durationBeats) - timeOf(n.startBeat);
    const expected = notes.map((n) => ({
      id: n.id,
      pitch: n.pitch,
      time: timeOf(n.startBeat),
      duration: length(n),
      measureIndex: n.measureIndex,
    }));
    const to = this.loopSpan?.toBeat ?? this.song.lengthBeats;
    const accompaniment =
      this.hands === 'both' || !this.accompany
        ? []
        : this.song.notes
            .filter((n) => !this.inHands(n) && n.startBeat >= from - 1e-6 && n.startBeat < to)
            .map((n) => ({
              pitch: n.pitch,
              time: timeOf(n.startBeat),
              duration: Math.max(0.05, length(n)),
              velocity: 64,
            }));
    this.recording = { mode: this.mode, expected, accompaniment };
  }

  private flash(pitch: number, kind: Flash['kind'], t: number): void {
    this.flashes.push({ pitch, kind, until: t + 0.35 });
  }

  /** In wait mode, plays the other hand's notes that belong between this step and the next. */
  private accompanyStep(step: Step, t: number): void {
    if (!this.accompany || !this.synth || this.hands === 'both') return;
    const next = this.wait.current?.beat ?? this.loopSpan?.toBeat ?? this.song.lengthBeats;
    const secPerBeat = (b: number) => this.tempoMap.secondsPerBeatAt(b) / this.tempo;
    for (const n of accompanimentBetween(this.song, this.hands, step.beat, next)) {
      const when = t + (n.startBeat - step.beat) * secPerBeat(step.beat);
      this.synth.play(n.pitch, when, n.durationBeats * secPerBeat(n.startBeat), 70);
    }
  }

  /** A looped section was played through in wait mode: report it and start it again. */
  private finishWaitLoop(): void {
    const t = this.time();
    const stats = this.wait.stats;
    const total = stats.correct + stats.wrong;
    this.reportLoopRun(
      { wrong: stats.wrong, missed: 0, accuracy: total === 0 ? 0 : stats.correct / total },
      this.runStartedAt ? t - this.runStartedAt : 0,
    );
    this.loopRestartAt = t + LOOP_PAUSE;
  }

  private reportLoopRun(
    run: { wrong: number; missed: number; accuracy: number },
    seconds: number,
  ): void {
    const playedTempo = this.tempo;
    const outcome = this.loopTrainer.record(run, playedTempo);
    if (outcome.raised) {
      this.tempo = outcome.tempo;
      this.onTempo(outcome.tempo);
    }
    this.emitLoopRun({ ...outcome, ...run, mode: this.mode, playedTempo, seconds });
  }

  private emitLoopRun(report: LoopRunReport): void {
    for (const fn of this.loopListeners) fn(report);
  }

  private finishWait(): void {
    const t = this.time();
    this.finishedAt = t;
    const notes = this.steps.flatMap((s) => s.notes);
    const from = this.steps[0]?.beat ?? 0;
    const tl = new Timeline(this.song, this.tempo, 0, from);
    this.keepRecording((b) => tl.timeOf(b), notes, from);
    const stats = this.wait.stats;
    const total = stats.correct + stats.wrong;
    const summary: RunSummary = {
      notes: stats.correct,
      hit: stats.correct,
      early: 0,
      late: 0,
      missed: 0,
      extra: stats.wrong,
      accuracy: total === 0 ? 0 : stats.correct / total,
      meanOffsetMs: 0,
      hardestMeasures: [...stats.wrongByMeasure.entries()]
        .map(([measureIndex, problems]) => ({ measureIndex, problems }))
        .sort((a, b) => b.problems - a.problems)
        .slice(0, 3),
    };
    this.summary = summary;
    this.onFinish(summary, this.startedAt ? t - this.startedAt : 0);
  }

  // --- Listen and play-along ----------------------------------------------------------------

  /** Starts listen or play-along from the current step's beat, or from the loop's start. */
  start(): void {
    if (this.mode === 'wait') return;
    this.stop();
    const t = this.time();
    const span = this.loopSpan;
    const fromBeat = span ? span.fromBeat : this.beatForStart();
    const toBeat = span ? span.toBeat : this.song.lengthBeats;
    const leadIn = this.countIn && this.mode === 'play-along' ? COUNTDOWN : LEAD_IN;
    this.endBeat = toBeat;
    this.timeline = new Timeline(this.song, this.tempo, t + leadIn, fromBeat);
    this.summary = null;
    this.done.clear();
    this.judged.clear();
    this.labels = [];
    if (!span || !this.startedAt) this.startedAt = t + leadIn;
    this.runStartedAt = t + leadIn;
    this.marks.clear();
    this.resetRun();
    this.tally.reset();
    this.resetChords();
    this.finishedAt = 0;
    this.homed = false;
    this.homing = null;
    const tl = this.timeline;
    this.playback = this.playbackFor(tl);
    this.cues = this.song.notes
      .filter(
        (n) => this.inHands(n) && n.startBeat >= fromBeat - 1e-6 && n.startBeat < toBeat - 1e-6,
      )
      .map((n) => ({ pitch: n.pitch, time: tl.timeOf(n.startBeat) }))
      .sort((a, b) => a.time - b.time);
    this.cued = 0;
    this.clicks = this.metronome ? this.clickTimes(tl, fromBeat) : [];
    this.clicked = 0;
    if (this.mode === 'play-along') {
      const timed: TimedNote[] = tl.timedNotes(this.song, this.hands, toBeat - 1e-6);
      this.scorer = new PlayAlongScorer(timed, {
        tempoFactor: this.tempo,
        latencyBySource: this.latency,
      });
    }
    // Count-in clicks over the lead-in.
    this.countInClicks(t, t + leadIn, fromBeat);
    this.emitStatus();
  }

  /** The notes a run on `tl` plays, from its start to the end of the run. */
  private playbackFor(tl: Timeline): PlaybackCursor {
    const fromBeat = tl.startBeat;
    const toBeat = this.endBeat;
    // Listen plays every note; play-along plays the other hand when the learner asks for it.
    // The other hand plays without the file's pedal: it would hold the learner's notes too.
    const events =
      this.mode === 'listen'
        ? buildPlayback(this.song, { fromBeat, toBeat, touch: this.touch })
        : this.accompany
          ? buildPlayback(this.song, {
              hands: this.hands,
              accompany: true,
              fromBeat,
              toBeat,
              pedals: false,
              touch: this.touch,
            })
          : [];
    return new PlaybackCursor(
      events,
      { time: tl.startTime, seconds: tl.tempo.beatToSeconds(fromBeat) },
      tl.factor,
    );
  }

  stop(): void {
    this.timeline = null;
    this.scorer = null;
    this.playback = null;
    this.clicks = [];
    // Notes already sent ahead to a MIDI keyboard would otherwise keep sounding.
    this.synth?.silence?.();
    this.emitStatus();
  }

  /**
   * Moves the position to `beat`, as dragging the score does (P4-18): the score, the cursor and the
   * falling notes all follow. A playing run stops, and Play starts again from here; wait mode moves
   * to the step at or after `beat`. Marks already made stay on the notes before it.
   */
  seek(beat: number): void {
    const from = this.loopSpan?.fromBeat ?? 0;
    const to = this.loopSpan?.toBeat ?? this.song.lengthBeats;
    const target = Math.min(Math.max(beat, from), to);
    if (this.timeline) this.stop();
    this.lead = null;
    this.leadPending = false;
    this.finishedAt = 0;
    this.homed = false;
    this.homing = null;
    this.summary = null;
    this.beat = target;
    if (this.mode === 'wait' && this.steps.length > 0) {
      const at = this.steps.findIndex((s) => s.beat >= target - 1e-6);
      // Past the last step, wait on the last one rather than finishing the run.
      const index = at < 0 ? this.steps.length - 1 : at;
      for (const s of this.steps.slice(index)) for (const n of s.notes) this.done.delete(n.id);
      if (index !== this.wait.index) this.wait.seek(index);
    }
    this.emitStatus();
  }

  private beatForStart(): number {
    const first = this.steps[0]?.beat ?? 0;
    return this.beat > first + 1e-6 && this.beat < this.song.lengthBeats
      ? this.beat
      : this.openingBeat(first);
  }

  // --- Per frame ----------------------------------------------------------------------------

  frame(): number {
    const t = this.time();
    const perf = performance.now() / 1000;
    const dt = this.lastFramePerf ? Math.min(0.1, perf - this.lastFramePerf) : 0;
    this.lastFramePerf = perf;
    this.ageWhileStill(t, perf);
    this.flashes = this.flashes.filter((f) => f.until > t);
    // A little after a run ends, the display glides back to the start of the piece, keeping the
    // marks and the summary. The score view rides along on `beat` (score-controller.ts).
    if (this.finishedAt > 0 && !this.homed && t - this.finishedAt > HOME_AFTER_SECONDS) {
      this.homed = true;
      const to = this.homeBeat;
      if (this.glideHome && Math.abs(this.beat - to) > 1e-3) {
        this.homing = { from: this.beat, to, at: t, seconds: homeSeconds(this.beat - to) };
      } else this.beat = to;
    }
    if (this.homing) {
      const h = this.homing;
      const k = Math.min(1, Math.max(0, (t - h.at) / h.seconds));
      this.beat = h.from + (h.to - h.from) * easeInOut(k);
      if (k >= 1) this.homing = null;
    }
    if (this.holds.size > 0) this.runHolds(t);
    if (this.labels.length > 0) this.labels = this.labels.filter((l) => l.until > t);
    for (const [pitch, state] of this.keys) {
      if (state !== 'held' && !this.flashes.some((f) => f.pitch === pitch))
        this.keys.set(pitch, 'held');
    }
    if (this.mode === 'wait') {
      if (this.loopRestartAt && t >= this.loopRestartAt) {
        this.loopRestartAt = 0;
        this.runStartedAt = 0;
        this.resetRun();
        this.done.clear();
        this.wait.reset();
        this.leadPending = this.countIn;
        this.startCountIn();
      }
      const lead = this.lead;
      if (lead) {
        // The count-in and the opening run in time, then the run waits at the first step.
        this.beat = Math.min(lead.timeline.beatAt(this.display()), lead.untilBeat);
        this.schedule(lead.playback, t);
        if (t >= lead.timeline.timeOf(lead.untilBeat)) this.lead = null;
      } else if (!this.leadPending) {
        this.runWaitClick(t);
        const target =
          this.homed || this.scrubbing
            ? this.beat
            : (this.wait.current?.beat ?? this.loopSpan?.toBeat ?? this.song.lengthBeats);
        // Time-based easing: the same glide at 60 and 120 Hz (a per-frame factor ran twice as fast).
        this.beat += (target - this.beat) * (1 - Math.exp(-dt * 11));
        if (Math.abs(target - this.beat) < 1e-3) this.beat = target;
      }
    } else if (this.timeline) {
      // The picture follows a steady clock; judging and scheduling use the audio clock itself.
      this.beat = this.timeline.beatAt(this.display());
      this.runSchedule(t);
      // The piece strikes its own keys as their notes start, so a repeated note dips the key again.
      while (this.cued < this.cues.length) {
        const c = this.cues[this.cued];
        if (!c || c.time > t) break;
        this.cued += 1;
        this.strikes.set(c.pitch, c.time);
      }
      if (this.scorer) {
        for (const r of this.scorer.update(t)) {
          this.judged.set(r.note.id, 'missed');
          this.flash(r.note.pitch, 'missed', t);
          this.marks.set(r.note.id, 'wrong');
          this.tally.missed();
          this.chordNote(r);
        }
        if (this.mode === 'play-along') {
          this.onExpected(this.upcomingPitches(t));
        }
      }
      const end = this.timeline.timeOf(this.endBeat);
      if (t > end + 0.3) this.finishPlayback(t);
    }
    this.emitStatus();
    return t;
  }

  /**
   * While the practice clock stands still (iPadOS interrupted the sound, or a dropout stalled it),
   * a run waits for the sound, but what the screen shows for a key once it is played must not:
   * the flash and bloom, the early/late label, the key's dip and an ended hold's fade age on the
   * page's clock instead, so a key let go goes dark as usual (P5-09); so does the pause before a
   * wait-mode loop goes round again. Nothing that is heard moves, so the run goes on in step with
   * its sound when the clock moves again.
   */
  private ageWhileStill(t: number, perf: number): void {
    if (t !== this.frameClock) {
      this.frameClock = t;
      this.clockMovedAt = perf;
      this.stillAged = 0;
      return;
    }
    const still = perf - this.clockMovedAt;
    if (still <= STILL_AFTER) return;
    const by = still - this.stillAged;
    this.stillAged = still;
    this.stood += by;
    for (const f of this.flashes) f.until -= by;
    for (const l of this.labels) l.until -= by;
    // A looped section played on a MIDI keyboard goes round again after its pause, sound or not.
    if (this.loopRestartAt) this.loopRestartAt -= by;
    for (const [pitch, at] of this.strikes) this.strikes.set(pitch, at - by);
    for (const h of this.holds.values()) {
      if (h.end === undefined) continue;
      // Both ends move, so the drained part drawn stays the same while it fades.
      h.start -= by;
      h.end -= by;
    }
  }

  /** The steady click in wait mode: it keeps time at the practice tempo, whatever is played. */
  private runWaitClick(t: number): void {
    const audible = this.clickOut !== null || this.synth !== null;
    // While the sound is held up the click starts afresh once it is back, rather than catching up.
    if (!this.metronome || !audible || this.soundHeld() || (this.wait.finished && !this.loop)) {
      this.waitClick = null;
      return;
    }
    // Start afresh after a pause (a background tab) instead of catching up.
    if (!this.waitClick || this.waitClick.next < t - 0.5) {
      this.waitClick = { next: t + 0.1, count: 0 };
    }
    const beat = this.wait.current?.beat ?? this.loopSpan?.fromBeat ?? 0;
    const { unit, perBar } = pulseAt(this.song, beat);
    const interval = Math.max(0.1, (this.tempoMap.secondsPerBeatAt(beat) * unit) / this.tempo);
    while (this.waitClick.next < t + SCHEDULE_AHEAD) {
      this.click(this.waitClick.next, this.waitClick.count % perBar === 0);
      this.waitClick.next += interval;
      this.waitClick.count += 1;
    }
  }

  private upcomingPitches(t: number): number[] {
    const tl = this.timeline;
    if (!tl) return [];
    const set = new Set<number>();
    for (const n of this.song.notes) {
      if (!this.inHands(n)) continue;
      const nt = tl.timeOf(n.startBeat);
      if (nt > t - 0.15 && nt < t + 0.35) set.add(n.pitch);
    }
    return [...set].sort((a, b) => a - b);
  }

  private runSchedule(t: number): void {
    while (this.clicked < this.clicks.length) {
      const c = this.clicks[this.clicked];
      if (!c || c.time > t + SCHEDULE_AHEAD) break;
      this.clicked += 1;
      if (c.time >= t - 0.05) this.click(c.time, c.accent);
    }
    if (this.playback) this.schedule(this.playback, t);
  }

  /** Hands the notes due soon to the instrument. */
  private schedule(cursor: PlaybackCursor, t: number): void {
    const synth = this.synth;
    if (!synth) return;
    // A MIDI output that cannot drop stamped notes on Stop asks for a shorter look-ahead (P6-02).
    const ahead = Math.min(SCHEDULE_AHEAD, synth.lookAhead ?? SCHEDULE_AHEAD);
    for (const e of cursor.take(t + ahead, t)) {
      if (e.kind === 'note') synth.play(e.pitch, e.time, e.duration, e.velocity, e.heldDuration);
      else synth.pedal?.(e.pedal, e.value, e.time);
    }
  }

  private finishPlayback(t: number): void {
    const scorer = this.scorer;
    const tl = this.timeline;
    this.timeline = null;
    this.finishedAt = t;
    let summary: RunSummary | null = null;
    if (scorer && tl && this.mode === 'play-along') {
      for (const r of scorer.finish()) this.chordNote(r);
      if (this.scaleDrill) this.scales.finish();
      const measureAt = (time: number) => {
        const beat = tl.beatAt(time);
        return this.song.measures.findLast((m) => m.startBeat <= beat + 1e-6)?.index;
      };
      summary = summarise(
        scorer.results,
        scorer.extras.map((e) => ({ measureIndex: measureAt(e.time) })),
      );
    }
    this.scorer = null;
    if (this.loop) {
      // Looping: report the run and go round again; the whole-piece summary is not shown.
      const seconds = this.runStartedAt ? t - this.runStartedAt : 0;
      if (summary) {
        this.reportLoopRun(
          { wrong: summary.extra, missed: summary.missed, accuracy: summary.accuracy },
          seconds,
        );
      } else {
        this.emitLoopRun({
          run: 0,
          clean: true,
          streak: 0,
          tempo: this.tempo,
          raised: false,
          mode: this.mode,
          accuracy: 1,
          wrong: 0,
          missed: 0,
          playedTempo: this.tempo,
          seconds,
        });
      }
      this.start();
      return;
    }
    if (summary && tl) {
      const end = this.endBeat;
      const notes = this.song.notes.filter(
        (n) => this.inHands(n) && n.startBeat >= tl.startBeat - 1e-6 && n.startBeat < end - 1e-6,
      );
      this.keepRecording((b) => tl.timeOf(b), notes, tl.startBeat);
    }
    if (summary) {
      this.summary = summary;
      this.onFinish(summary, t - this.startedAt);
    }
    this.emitStatus();
  }
}
