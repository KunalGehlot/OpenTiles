//! Synthetic accuracy harness (PLAN.md P0-08).
//!
//! Renders random passages of single notes and 2–3 note chords between C2 and C7 with the
//! piano-like synthesiser, then measures correct- and wrong-note acceptance exactly as the
//! `evaluate` CLI does for real recordings. Synthetic audio is easier than a real piano in a real
//! room, so these bounds are a regression guard, not evidence for the G0 gate.

use opentiles_engine::eval::{evaluate, EvalOptions, EvalReport, TruthNote};
use opentiles_engine::synth::{random_passage, render, PassageOptions, Rng, SynthOptions};
use opentiles_engine::{DetectorConfig, Mode};

/// Bounds (correct at least, wrong at most) for the four-note suites below, a little under what
/// was measured on 2026-10-23 (wait 81.2 % / 9.6 %, pedal 59.3 % / 8.1 %, play-along
/// 72.5 % / 2.7 %): regression guards, far from the spec's 95 % and 3 %; see `four_note`.
const FOUR_NOTE_WAIT: (f64, f64) = (0.78, 0.12);
const FOUR_NOTE_PEDAL: (f64, f64) = (0.55, 0.11);
const FOUR_NOTE_PLAY: (f64, f64) = (0.70, 0.04);
/// The same for the two-handed scale suites, measured on 2026-10-23 (wait 87.2 % / 6.4 %,
/// play-along 65.6 % / 4.1 %; an octave below a played note is the commonest wrong note accepted,
/// 12 % in wait mode); see `scale_pairs`.
const SCALES_WAIT: (f64, f64) = (0.84, 0.08);
const SCALES_PLAY: (f64, f64) = (0.62, 0.06);
/// Share of chords played exactly as expected that still got a wrong-note report, at most, for the
/// four-note suites (wait, pedal, play-along) and the scale suites (wait, play-along). Measured on
/// 2026-12-05 after octave candidates were judged against the other expected notes' harmonics:
/// four-note 8.8 % / 13.8 % / 9.4 %, scales 1.5 % / 3.3 % (before: 28.8 % / 34.2 % / 42.5 % and
/// 17.4 % / 40.0 %, mostly the octave above or below an expected note reported as played). With
/// the wait-mode `wrong` threshold lowered from 0.45 to 0.30, four-note wait rises to 21.3 % and
/// with pedal to 23.3 %.
const FOUR_NOTE_FALSE: (f64, f64, f64) = (0.12, 0.17, 0.13);
const SCALES_FALSE: (f64, f64) = (0.04, 0.05);
/// Share of wrong notes played instead of an expected one that were reported, at least, for the
/// same suites. Measured on 2026-12-05: four-note 67.7 % / 36.1 % / 73.8 %, scales 81.7 % /
/// 75.2 % (before the change above: 71.5 % / 41.6 % / 78.4 % and 88.7 % / 82.4 %; the scales lost
/// most where the right hand plays an octave below the expected note and lands on a harmonic of
/// the left hand's note, which no longer counts as played).
const FOUR_NOTE_REPORTED: (f64, f64, f64) = (0.64, 0.33, 0.70);
const SCALES_REPORTED: (f64, f64) = (0.78, 0.72);

/// Acceptance rate of the wrong-note pass that moved one expected pitch by `delta` semitones.
fn substitution_rate(r: &EvalReport, delta: i16) -> f64 {
    r.wrong_by_substitution
        .iter()
        .find(|(d, _)| *d == delta)
        .map(|(_, t)| t.rate())
        .expect("substitution measured")
}

fn assert_false_reports(r: &EvalReport, at_most: f64) {
    assert!(
        r.false_wrong.rate() <= at_most,
        "false wrong-note reports {}",
        r.false_wrong.rate()
    );
}

/// Wrong-note reporting, the other half of a wrong-note decision: the note played instead of the
/// expected one is flagged as wrong, and a chord played as expected rarely is. Bounds are a little
/// under / over what was measured on 2026-12-05 (see the callers).
fn assert_wrong_reporting(r: &EvalReport, reported_at_least: f64, false_at_most: f64) {
    assert!(
        r.wrong_reported.rate() >= reported_at_least,
        "wrong notes reported {}",
        r.wrong_reported.rate()
    );
    assert_false_reports(r, false_at_most);
}

/// An octave off is the commonest mistake the detector has to catch (an octave below a played
/// note is also the commonest wrong note accepted, see `SCALES_WAIT`), so the ±12 passes are
/// bounded on their own as well as in the overall wrong-note rate.
fn assert_octaves_rejected(r: &EvalReport, at_most: f64) {
    for d in [-12, 12] {
        let rate = substitution_rate(r, d);
        assert!(
            rate <= at_most,
            "wrong note {d:+} semitones accepted {rate}"
        );
    }
}

fn run_suite(mode: Mode, pedal: bool, seeds: std::ops::Range<u64>, sample_rate: f32) -> EvalReport {
    run_passages(mode, pedal, seeds, sample_rate, &PassageOptions::default())
}

fn run_passages(
    mode: Mode,
    pedal: bool,
    seeds: std::ops::Range<u64>,
    sample_rate: f32,
    passage: &PassageOptions,
) -> EvalReport {
    let mut total = EvalReport::default();
    for seed in seeds {
        let opts = SynthOptions {
            seed,
            sustain_pedal: pedal,
            sample_rate,
            ..SynthOptions::default()
        };
        let mut rng = Rng::new(seed * 7919);
        let (notes, length) = random_passage(&mut rng, passage);
        let audio = render(&notes, length, &opts);
        let truth: Vec<TruthNote> = notes
            .iter()
            .map(|n| TruthNote {
                onset_s: n.onset_s,
                pitch: n.pitch,
            })
            .collect();
        let cfg = DetectorConfig::new(sample_rate).with_mode(mode);
        total.merge(&evaluate(&audio, &cfg, &truth, &EvalOptions::default()));
    }
    total
}

#[test]
fn wait_mode_without_pedal() {
    let r = run_suite(Mode::Wait, false, 1..7, 48000.0);
    println!("Wait mode, no pedal, 48 kHz\n{}", r.summary());
    assert!(
        r.correct.rate() >= 0.95,
        "correct-note acceptance {}",
        r.correct.rate()
    );
    assert!(
        r.wrong.rate() <= 0.03,
        "wrong-note acceptance {}",
        r.wrong.rate()
    );
    // Measured 2026-12-05: -12 0.0 %, +12 2.6 %; reported 94.1 % (94.7 % before octave candidates
    // were judged against the other expected notes' harmonics), false reports 0.8 % of chords
    // (2/240). With the wait-mode `wrong` threshold raised from 0.45 to 0.80, reported drops
    // to 78.5 %.
    assert_octaves_rejected(&r, 0.05);
    assert_wrong_reporting(&r, 0.90, 0.03);
}

/// Deliberately harsh: every note rings for 2.5 s under the pedal while random chords across five
/// octaves follow every 0.3–0.8 s, so new bass notes compete with a dense bed of ringing partials.
/// This is the detector's known weak spot (bass under heavy pedal); the bound guards against
/// regressions until real recordings (PLAN.md P0-13) show where to improve.
#[test]
fn wait_mode_with_pedal() {
    let r = run_suite(Mode::Wait, true, 11..17, 48000.0);
    println!("Wait mode, sustain pedal, 48 kHz\n{}", r.summary());
    assert!(
        r.correct.rate() >= 0.85,
        "correct-note acceptance {}",
        r.correct.rate()
    );
    assert!(
        r.wrong.rate() <= 0.03,
        "wrong-note acceptance {}",
        r.wrong.rate()
    );
    // Measured 2026-12-05: -12 3.0 %, +12 2.6 %; reported 79.6 % (80.4 % before), false reports
    // 2.1 % of chords (5/240; 3.3 % before). With `wrong` at 0.80, reported drops to 51.2 %.
    assert_octaves_rejected(&r, 0.06);
    assert_wrong_reporting(&r, 0.75, 0.06);
}

/// Play-along errs towards precision (spec §7, step 6): on the same audio and answer key it must
/// accept fewer wrong notes than wait mode, and no more correct ones.
#[test]
fn play_along_mode_is_stricter() {
    let play = run_suite(Mode::PlayAlong, false, 21..25, 44100.0);
    let wait = run_suite(Mode::Wait, false, 21..25, 44100.0);
    println!("Play-along mode, no pedal, 44.1 kHz\n{}", play.summary());
    println!(
        "Wait mode on the same passages, 44.1 kHz\n{}",
        wait.summary()
    );
    assert!(
        play.correct.rate() >= 0.90,
        "correct-note acceptance {}",
        play.correct.rate()
    );
    // Measured 2026-12-05: 0.21 % (2/948). With play-along `accept` at 0.34 or at wait mode's
    // 0.25 this rises to 0.32 % (3/948) / 1.69 %.
    assert!(
        play.wrong.rate() <= 0.006,
        "wrong-note acceptance {}",
        play.wrong.rate()
    );
    assert!(
        play.wrong.rate() < wait.wrong.rate(),
        "play-along accepts wrong notes at {}, wait mode at {}",
        play.wrong.rate(),
        wait.wrong.rate()
    );
    assert!(
        play.correct.rate() <= wait.correct.rate(),
        "play-along accepts correct notes at {}, wait mode at {}",
        play.correct.rate(),
        wait.correct.rate()
    );
    // Measured 2026-12-05: reported 94.3 % (95.2 % before), false reports 0.6 % of chords (1/160;
    // 3.1 % before).
    assert_wrong_reporting(&play, 0.90, 0.06);
}

#[test]
fn decisions_are_fast_enough() {
    let r = run_suite(Mode::Wait, false, 31..33, 48000.0);
    let median = opentiles_engine::eval::percentile(&r.decision_latency_ms, 0.5);
    let p90 = opentiles_engine::eval::percentile(&r.decision_latency_ms, 0.9);
    println!("decision latency median {median:.1} ms, p90 {p90:.1} ms");
    // Spec §7 budget: analysis window + hop ≤ 50 ms (bass notes are allowed their longer window).
    assert!(median <= 50.0, "median decision latency {median} ms");
    // The p90 is set by bass notes, decided `bass_decision_delay_s` (66 ms) after the onset plus
    // up to a hop. Measured 2026-12-05: 72.4 ms.
    assert!(p90 <= 80.0, "p90 decision latency {p90} ms");
}

/// Four-note chords as the chord drills play them (P7-10): sevenths, add9 and sixths, some
/// inverted, from C3 to C6. Spec targets cover single notes and 2–3 note chords; four notes are
/// "best effort", so these bounds guard the numbers measured when they were added (2026-10-23)
/// and the drills show a hint to use MIDI or the on-screen keys until real recordings meet the
/// targets. Never loosen the detector to make these pass.
fn four_note() -> PassageOptions {
    PassageOptions {
        low: 48,
        high: 84,
        four_note: true,
        ..PassageOptions::default()
    }
}

#[test]
fn four_note_chords_in_wait_mode() {
    let r = run_passages(Mode::Wait, false, 41..47, 48000.0, &four_note());
    println!(
        "Four-note chords, wait mode, no pedal, 48 kHz\n{}",
        r.summary()
    );
    assert!(
        r.correct.rate() >= FOUR_NOTE_WAIT.0,
        "correct-note acceptance {}",
        r.correct.rate()
    );
    assert!(
        r.wrong.rate() <= FOUR_NOTE_WAIT.1,
        "wrong-note acceptance {}",
        r.wrong.rate()
    );
    assert_wrong_reporting(&r, FOUR_NOTE_REPORTED.0, FOUR_NOTE_FALSE.0);
}

#[test]
fn four_note_chords_with_pedal() {
    let r = run_passages(Mode::Wait, true, 51..57, 48000.0, &four_note());
    println!(
        "Four-note chords, wait mode, sustain pedal, 48 kHz\n{}",
        r.summary()
    );
    assert!(
        r.correct.rate() >= FOUR_NOTE_PEDAL.0,
        "correct-note acceptance {}",
        r.correct.rate()
    );
    assert!(
        r.wrong.rate() <= FOUR_NOTE_PEDAL.1,
        "wrong-note acceptance {}",
        r.wrong.rate()
    );
    assert_wrong_reporting(&r, FOUR_NOTE_REPORTED.1, FOUR_NOTE_FALSE.1);
}

#[test]
fn four_note_chords_in_play_along() {
    let r = run_passages(Mode::PlayAlong, false, 61..65, 44100.0, &four_note());
    println!(
        "Four-note chords, play-along, no pedal, 44.1 kHz\n{}",
        r.summary()
    );
    assert!(
        r.correct.rate() >= FOUR_NOTE_PLAY.0,
        "correct-note acceptance {}",
        r.correct.rate()
    );
    assert!(
        r.wrong.rate() <= FOUR_NOTE_PLAY.1,
        "wrong-note acceptance {}",
        r.wrong.rate()
    );
    assert_wrong_reporting(&r, FOUR_NOTE_REPORTED.2, FOUR_NOTE_FALSE.2);
}

/// Scales with both hands as the scale drills play them (P7-22): pairs of notes an octave apart,
/// two octaves apart (the lower note's harmonics land on the upper one) or in contrary motion,
/// from C2 to C7, a pair every 0.25 to 0.5 s. The spec's targets cover two-note chords, but octaves
/// are the hard case for a score-informed detector; these suites report the numbers and guard
/// against regressions, and the drills show a hint to use MIDI or the on-screen keys until real
/// recordings meet the targets. Never loosen the detector to make these pass.
fn scale_pairs() -> PassageOptions {
    PassageOptions {
        chords: 45,
        low: 36,
        high: 96,
        min_gap_s: 0.25,
        max_gap_s: 0.5,
        scale_pairs: true,
        ..PassageOptions::default()
    }
}

#[test]
fn scales_hands_together_in_wait_mode() {
    let r = run_passages(Mode::Wait, false, 71..77, 48000.0, &scale_pairs());
    println!(
        "Scales, hands together, wait mode, no pedal, 48 kHz\n{}",
        r.summary()
    );
    assert!(
        r.correct.rate() >= SCALES_WAIT.0,
        "correct-note acceptance {}",
        r.correct.rate()
    );
    assert!(
        r.wrong.rate() <= SCALES_WAIT.1,
        "wrong-note acceptance {}",
        r.wrong.rate()
    );
    assert_wrong_reporting(&r, SCALES_REPORTED.0, SCALES_FALSE.0);
}

#[test]
fn scales_hands_together_in_play_along() {
    let r = run_passages(Mode::PlayAlong, false, 81..85, 44100.0, &scale_pairs());
    println!(
        "Scales, hands together, play-along, no pedal, 44.1 kHz\n{}",
        r.summary()
    );
    assert!(
        r.correct.rate() >= SCALES_PLAY.0,
        "correct-note acceptance {}",
        r.correct.rate()
    );
    assert!(
        r.wrong.rate() <= SCALES_PLAY.1,
        "wrong-note acceptance {}",
        r.wrong.rate()
    );
    assert_wrong_reporting(&r, SCALES_REPORTED.1, SCALES_FALSE.1);
}
