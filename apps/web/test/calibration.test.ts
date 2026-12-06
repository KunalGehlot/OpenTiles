// Input calibration per device (P1-19, P1-20), kept in the settings table on this device only.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  getMicCalibration,
  getMidiCalibration,
  micCalibrationSkipped,
  setMicCalibration,
  setMidiCalibration,
  skipMicCalibration,
  type MicCalibration,
} from '../src/storage/calibration';
import { db } from '../src/storage/db';

const mic = (latency: number | null): MicCalibration => ({
  noiseDb: -70,
  roomDb: -55.5,
  peakDb: -12,
  tuningCents: 3,
  latency,
  measuredAt: 1000,
});

beforeEach(() => db.settings.clear());

describe('calibration per device', () => {
  it('keeps MIDI latency for each keyboard apart', async () => {
    expect(await getMidiCalibration('Digital Piano')).toBeNull();
    await setMidiCalibration('Digital Piano', { latency: 0.012, measuredAt: 5 });
    await setMidiCalibration('Stage Keys', { latency: 0.03, measuredAt: 6 });
    expect(await getMidiCalibration('Digital Piano')).toEqual({ latency: 0.012, measuredAt: 5 });
    expect(await getMidiCalibration('Stage Keys')).toEqual({ latency: 0.03, measuredAt: 6 });
    expect(await getMidiCalibration('Another')).toBeNull();
  });

  it('keeps each microphone’s calibration, including a skipped speaker test', async () => {
    await setMicCalibration('Built-in Microphone', mic(0.08));
    await setMicCalibration('USB Mic', mic(null));
    expect(await getMicCalibration('Built-in Microphone')).toEqual(mic(0.08));
    expect(await getMicCalibration('USB Mic')).toEqual(mic(null));
    // MIDI and microphone calibrations of the same name do not mix.
    expect(await getMidiCalibration('USB Mic')).toBeNull();
  });

  it('stores a device without a name under "default"', async () => {
    await setMidiCalibration('', { latency: 0.02, measuredAt: 1 });
    await setMicCalibration('', mic(0.1));
    expect((await db.settings.get('calibration:midi:default'))?.value).toEqual({
      latency: 0.02,
      measuredAt: 1,
    });
    expect(await getMicCalibration('default')).toEqual(mic(0.1));
    expect(await getMidiCalibration('')).toEqual({ latency: 0.02, measuredAt: 1 });
  });

  it('remembers each skipped microphone once', async () => {
    expect(await micCalibrationSkipped('USB Mic')).toBe(false);
    await skipMicCalibration('USB Mic');
    await skipMicCalibration('USB Mic');
    await skipMicCalibration('');
    expect(await micCalibrationSkipped('USB Mic')).toBe(true);
    expect(await micCalibrationSkipped('default')).toBe(true);
    expect(await micCalibrationSkipped('')).toBe(true);
    expect(await micCalibrationSkipped('Built-in Microphone')).toBe(false);
    expect((await db.settings.get('calibration:mic-skipped-list'))?.value).toEqual([
      'USB Mic',
      'default',
    ]);
  });

  it('keeps a microphone labelled "skipped" apart from the skip list', async () => {
    await skipMicCalibration('USB Mic');
    await setMicCalibration('skipped', mic(0.05));
    expect(await getMicCalibration('skipped')).toEqual(mic(0.05));
    expect(await micCalibrationSkipped('USB Mic')).toBe(true);
    expect(await micCalibrationSkipped('skipped')).toBe(false);
    await skipMicCalibration('skipped');
    expect(await getMicCalibration('skipped')).toEqual(mic(0.05));
    expect(await micCalibrationSkipped('skipped')).toBe(true);
  });

  it('still loads what the old key scheme stored, and keeps it after migrating', async () => {
    await db.settings.bulkPut([
      { key: 'calibration:mic:USB Mic', value: mic(0.07) },
      { key: 'calibration:mic:skipped', value: ['Old Mic', 'default'] },
    ]);
    expect(await getMicCalibration('USB Mic')).toEqual(mic(0.07));
    expect(await micCalibrationSkipped('Old Mic')).toBe(true);
    expect(await micCalibrationSkipped('')).toBe(true);
    await skipMicCalibration('New Mic');
    expect(await micCalibrationSkipped('Old Mic')).toBe(true);
    expect(await micCalibrationSkipped('New Mic')).toBe(true);
    // An old calibration of a mic labelled "skipped" is an object, not the list.
    await db.settings.clear();
    await db.settings.put({ key: 'calibration:mic:skipped', value: mic(0.09) });
    expect(await getMicCalibration('skipped')).toEqual(mic(0.09));
    expect(await micCalibrationSkipped('anything')).toBe(false);
    // And an old skip list is never mistaken for that mic's calibration.
    await db.settings.put({ key: 'calibration:mic:skipped', value: ['Old Mic'] });
    expect(await getMicCalibration('skipped')).toBeNull();
  });
});
