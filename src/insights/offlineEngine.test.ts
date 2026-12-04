import { describe, expect, it } from 'vitest';
import type { Frame, TripState } from '../trip/tripCalculator';
import {
  emptyDriveProfile,
  HIGH_RPM,
  noteFrame,
  offlineTips,
  type DriveProfile,
} from './offlineEngine';

function trip(overrides: Partial<TripState> = {}): TripState {
  return {
    distanceKm: 4,
    elapsedSeconds: 100,
    averageSpeedKmh: 50,
    currentSpeedKmh: 50,
    fuelEstimateLper100km: 6.5,
    peakRpm: 2800,
    averageRpm: 2000,
    averageLoadPercent: 30,
    ...overrides,
  };
}

function frame(overrides: Partial<Frame> = {}): Frame {
  return {
    timestamp: 0,
    speedKmh: 0,
    rpm: 800,
    coolantCelsius: 40,
    loadPercent: 15,
    throttlePercent: 5,
    fuelPercent: 70,
    ...overrides,
  };
}

function profile(overrides: Partial<DriveProfile> = {}): DriveProfile {
  return { ...emptyDriveProfile(), sampleCount: 4, elapsedSeconds: 100, ...overrides };
}

describe('offline insights', () => {
  it('asks for more data before two frames have elapsed', () => {
    expect(offlineTips(emptyDriveProfile(), trip())).toEqual([
      'COLLECTING TRIP DATA.',
      'LOCAL RULES. NO NETWORK.',
    ]);
  });

  it('flags a high-rev share and names the peak as NVH drone', () => {
    const tips = offlineTips(profile({ highRpmSeconds: 40, lastTimestamp: 1 }), trip({ peakRpm: 5200 }));
    expect(tips.some((tip) => tip.includes('HIGH RPM'))).toBe(true);
    expect(tips.some((tip) => tip.includes('NVH DRONE') && tip.includes('5200'))).toBe(true);
  });

  it('flags idle time, harsh throttle, a cold engine, and lugging', () => {
    const tips = offlineTips(profile({
      idleSeconds: 30,
      lugSeconds: 20,
      harshThrottleCount: 3,
      maxThrottlePercent: 90,
      coolantNowCelsius: 48,
    }), trip());
    const text = tips.join(' ');
    expect(text).toMatch(/IDLE/);
    expect(text).toMatch(/HARSH THROTTLE/);
    expect(text).toMatch(/STILL WARMING/);
    expect(text).toMatch(/LUG/);
    expect(text).toMatch(/NVH BOOM/);
  });

  it('credits a steady cruise with the fuel estimate', () => {
    const tips = offlineTips(profile({ cruiseSeconds: 50 }), trip({ fuelEstimateLper100km: 5.4 }));
    expect(tips.some((tip) => tip.includes('CRUISE HOLD') && tip.includes('5.4'))).toBe(true);
  });

  it('accumulates idle, high rpm, and a throttle spike without counting the first frame', () => {
    let state = noteFrame(emptyDriveProfile(), frame({ timestamp: 1_000, speedKmh: 0, rpm: 800, throttlePercent: 10 }));
    state = noteFrame(state, frame({ timestamp: 2_000, speedKmh: 0, rpm: HIGH_RPM, throttlePercent: 50 }));
    expect(state.elapsedSeconds).toBeCloseTo(1);
    expect(state.idleSeconds).toBeCloseTo(1);
    expect(state.highRpmSeconds).toBeCloseTo(1);
    expect(state.harshThrottleCount).toBe(1);
    expect(state.coolantStartCelsius).toBe(40);
    expect(state.sampleCount).toBe(2);
  });

  it('returns the same lines for the same inputs', () => {
    const sample = profile({ idleSeconds: 25, highRpmSeconds: 30 });
    const totals = trip({ peakRpm: 4800 });
    expect(offlineTips(sample, totals)).toEqual(offlineTips(sample, totals));
  });
});
