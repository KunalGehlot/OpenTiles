// Input calibration per device (PLAN.md P1-19, P1-20), in the settings table on this device only.
// Keys hold the device's name as the browser reports it; nothing here leaves the device.
import { getSetting, setSetting } from './db';

export interface MidiCalibration {
  /** Seconds to subtract from note times in play-along. */
  latency: number;
  measuredAt: number;
}

export interface MicCalibration {
  /** Median per-bin room noise from the detector (dB), for comparison on later starts. */
  noiseDb: number | null;
  /** Quiet-room level (RMS dBFS). */
  roomDb: number | null;
  /** Loudest key played during calibration (RMS dBFS). */
  peakDb: number | null;
  /** Tuning offset from A = 440 Hz, cents. */
  tuningCents: number | null;
  /** Input latency for play-along, seconds (null when the speaker test was skipped). */
  latency: number | null;
  measuredAt: number;
}

const midiKey = (device: string) => `calibration:midi:${device || 'default'}`;
const micKey = (device: string) => `calibration:mic:${device || 'default'}`;
// The skip list lives outside the `calibration:mic:` prefix, so no device label can collide with it.
// Before it moved, it was stored at `calibration:mic:skipped`, which a microphone labelled
// "skipped" shared; the old key is still read (never deleted) so nothing stored is lost.
const MIC_SKIPPED = 'calibration:mic-skipped-list';
const LEGACY_MIC_SKIPPED = 'calibration:mic:skipped';

async function skippedList(): Promise<string[]> {
  const current = await getSetting<string[] | null>(MIC_SKIPPED, null);
  if (Array.isArray(current)) return current;
  const legacy = await getSetting<unknown>(LEGACY_MIC_SKIPPED, null);
  return Array.isArray(legacy) ? legacy.filter((x): x is string => typeof x === 'string') : [];
}

export function getMidiCalibration(device: string): Promise<MidiCalibration | null> {
  return getSetting<MidiCalibration | null>(midiKey(device), null);
}

export function setMidiCalibration(device: string, c: MidiCalibration): Promise<void> {
  return setSetting(midiKey(device), c);
}

export async function getMicCalibration(device: string): Promise<MicCalibration | null> {
  const v = await getSetting<unknown>(micKey(device), null);
  // Under the old scheme `calibration:mic:skipped` could hold the skip list, not a calibration.
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as MicCalibration) : null;
}

export function setMicCalibration(device: string, c: MicCalibration): Promise<void> {
  return setSetting(micKey(device), c);
}

/** Devices whose guided calibration the learner skipped; they are not asked again. */
export async function micCalibrationSkipped(device: string): Promise<boolean> {
  const list = await skippedList();
  return list.includes(device || 'default');
}

export async function skipMicCalibration(device: string): Promise<void> {
  const list = await skippedList();
  const key = device || 'default';
  if (!list.includes(key)) await setSetting(MIC_SKIPPED, [...list, key]);
}
