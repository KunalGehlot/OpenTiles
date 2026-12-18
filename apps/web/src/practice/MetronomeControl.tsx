// Metronome toggle and click volume for the practice bar (PLAN.md P1-13), or for the Options panel
// on a compact window (P5-09). The volume is the caller's state: the panel mounts its contents
// only while it is open, so a volume kept here would start again from the visit's first value.
import { Metronome } from 'lucide-react';
import { unlockAudio } from '../audio/context';
import { clickTrackFor } from '../audio/click-track';
import type { PracticeSession } from '../views/session';
import { savePracticePrefs } from './prefs';
import { t } from '../i18n';

/** Routes the session's clicks through the metronome's own volume. Call from a user gesture. */
export async function connectClickTrack(session: PracticeSession, volume?: number) {
  const track = clickTrackFor(await unlockAudio());
  if (volume !== undefined) track.volume = volume;
  session.setClickOutput((when, accent) => track.click(when, accent));
  return track;
}

export function MetronomeControl({
  session,
  on,
  volume,
  onVolume,
}: {
  session: PracticeSession;
  on: boolean;
  /** The click volume, 0 to 1. */
  volume: number;
  onVolume: (volume: number) => void;
}) {
  const toggle = () => {
    // The choice applies and is remembered at once; the click sound joins as soon as the browser
    // starts audio, which may only happen from a gesture (Safari): this click is one.
    session.setMetronome(!on);
    savePracticePrefs({ metronome: !on });
    connectClickTrack(session, volume).catch(() => {});
  };

  return (
    <span className="metronome-control">
      <button
        aria-pressed={on}
        title={
          on
            ? t('Metronome on: clicks on every beat, accented on the first beat of the bar')
            : t('Metronome off')
        }
        onClick={toggle}
      >
        <Metronome />
        <span className="btn-label">{t('Metronome')}</span>
      </button>
      {on && (
        <input
          type="range"
          className="metronome-volume"
          aria-label={t('Click volume')}
          title={t('Click volume')}
          min={0}
          max={100}
          step={5}
          value={Math.round(volume * 100)}
          onChange={(e) => {
            const v = Number(e.target.value) / 100;
            onVolume(v);
            savePracticePrefs({ clickVolume: v });
            void connectClickTrack(session, v);
          }}
        />
      )}
    </span>
  );
}
