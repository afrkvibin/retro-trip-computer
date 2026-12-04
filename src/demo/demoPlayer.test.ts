import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sampleDrive from '../../public/sample-drive.json';
import { DemoPlayer, sampleDriveUrl } from './demoPlayer';
import { resetAppStore, useAppStore } from '../store/appStore';
import type { Frame } from '../trip/tripCalculator';

const frames: Frame[] = [
  { timestamp: 1_000, speedKmh: 0, rpm: 800, coolantCelsius: 70, loadPercent: 10, throttlePercent: 0, fuelPercent: 70 },
  { timestamp: 1_500, speedKmh: 60, rpm: 2200, coolantCelsius: 72, loadPercent: 40, throttlePercent: 25, fuelPercent: 70 },
  { timestamp: 2_000, speedKmh: 90, rpm: 3100, coolantCelsius: 74, loadPercent: 35, throttlePercent: 20, fuelPercent: 69 },
];

describe('sample drive URL', () => {
  it('loads sample-drive.json under the Vite base path', () => {
    expect(sampleDriveUrl('/retro-trip-computer/')).toBe('/retro-trip-computer/sample-drive.json');
    expect(sampleDriveUrl('/retro-trip-computer')).toBe('/retro-trip-computer/sample-drive.json');
    expect(sampleDriveUrl('/')).toBe('/sample-drive.json');
  });
});

describe('bundled sample drive', () => {
  const sample = sampleDrive as Frame[];

  it('covers at least 10 minutes at 2 Hz with every PID field', () => {
    expect(sample.length).toBeGreaterThanOrEqual(1200);
    const span = sample[sample.length - 1].timestamp - sample[0].timestamp;
    expect(span).toBeGreaterThanOrEqual(10 * 60 * 1000);

    for (const frame of sample) {
      expect(frame.timestamp).toEqual(expect.any(Number));
      expect(frame.speedKmh).toBeGreaterThanOrEqual(0);
      expect(frame.speedKmh).toBeLessThanOrEqual(255);
      expect(frame.rpm).toBeGreaterThanOrEqual(0);
      expect(frame.coolantCelsius).toBeGreaterThanOrEqual(-40);
      expect(frame.coolantCelsius).toBeLessThanOrEqual(215);
      expect(frame.loadPercent).toBeGreaterThanOrEqual(0);
      expect(frame.loadPercent).toBeLessThanOrEqual(100);
      expect(frame.throttlePercent).toBeGreaterThanOrEqual(0);
      expect(frame.throttlePercent).toBeLessThanOrEqual(100);
      expect(frame.fuelPercent).toBeGreaterThanOrEqual(0);
      expect(frame.fuelPercent).toBeLessThanOrEqual(100);
    }
  });
});

describe('DemoPlayer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetAppStore();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetAppStore();
  });

  it('grows trip distance and loops back to the first frame', () => {
    const seen: Frame[] = [];
    const player = new DemoPlayer(frames, (frame) => {
      seen.push(frame);
      useAppStore.getState().processFrame(frame);
    });

    player.start();
    expect(seen.map((frame) => frame.speedKmh)).toEqual([0]);
    expect(useAppStore.getState().tripState.distanceKm).toBe(0);

    vi.advanceTimersByTime(500);
    expect(useAppStore.getState().tripState.distanceKm).toBeGreaterThan(0);

    vi.advanceTimersByTime(1000);
    expect(seen.map((frame) => frame.speedKmh)).toEqual([0, 60, 90, 0]);

    const timestamps = seen.map((frame) => frame.timestamp);
    expect(timestamps[1]).toBeGreaterThan(timestamps[0]);
    expect(timestamps[2]).toBeGreaterThan(timestamps[1]);
    expect(timestamps[3]).toBeGreaterThan(timestamps[2]);
    expect(useAppStore.getState().tripState.distanceKm).toBeGreaterThan(0);

    player.stop();
    vi.advanceTimersByTime(2000);
    expect(seen).toHaveLength(4);
  });

  it('reset rewinds playback without starting a second timer', () => {
    const seen: number[] = [];
    const player = new DemoPlayer(frames, (frame) => seen.push(frame.speedKmh));
    player.start();
    vi.advanceTimersByTime(1000);
    expect(seen).toEqual([0, 60, 90]);

    player.reset();
    expect(seen[seen.length - 1]).toBe(0);

    vi.advanceTimersByTime(500);
    expect(seen[seen.length - 1]).toBe(60);
    player.stop();
  });
});
