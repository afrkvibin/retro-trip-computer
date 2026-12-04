import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import type { Frame, TripState } from '../trip/tripCalculator';
import { emptyDriveProfile, noteFrame, offlineTips, type DriveProfile } from './offlineEngine';

/**
 * Offline insights stay inside a fixed shape for any finite drive profile,
 * and the share rules fire when that share dominates the trip.
 *
 * Tag: Feature: retro-trip-computer, Property 7: Offline insights shape and share rules
 */

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

const tripArb: fc.Arbitrary<TripState> = fc.record({
  distanceKm: finite(0, 500),
  elapsedSeconds: finite(0, 20_000),
  averageSpeedKmh: finite(0, 200),
  currentSpeedKmh: finite(0, 200),
  fuelEstimateLper100km: finite(0, 30),
  peakRpm: finite(0, 7000),
  averageRpm: finite(0, 6000),
  averageLoadPercent: finite(0, 100),
});

const profileArb: fc.Arbitrary<DriveProfile> = fc.record({
  elapsedSeconds: finite(0, 20_000),
  idleSeconds: finite(0, 20_000),
  highRpmSeconds: finite(0, 20_000),
  lugSeconds: finite(0, 20_000),
  cruiseSeconds: finite(0, 20_000),
  harshThrottleCount: fc.integer({ min: 0, max: 40 }),
  maxThrottlePercent: finite(0, 100),
  lastThrottlePercent: finite(0, 100),
  lastTimestamp: fc.option(fc.integer({ min: 0, max: 2_000_000_000_000 }), { nil: null }),
  coolantStartCelsius: fc.option(finite(-40, 130), { nil: null }),
  coolantNowCelsius: finite(-40, 130),
  sampleCount: fc.integer({ min: 0, max: 5_000 }),
});

const frameArb: fc.Arbitrary<Frame> = fc.record({
  timestamp: fc.integer({ min: 0, max: 2_000_000_000_000 }),
  speedKmh: finite(0, 180),
  rpm: finite(0, 7000),
  coolantCelsius: finite(-40, 130),
  loadPercent: finite(0, 100),
  throttlePercent: finite(0, 100),
  fuelPercent: finite(0, 100),
});

describe('Offline insights — Property 7', () => {
  it('always returns a short list of non-empty lines and is deterministic', () => {
    fc.assert(
      fc.property(profileArb, tripArb, (profile, trip) => {
        const first = offlineTips(profile, trip);
        const second = offlineTips(profile, trip);
        return (
          first.length >= 2
          && first.length <= 5
          && first.every((tip) => tip.length > 0 && tip.length < 80)
          && first.join('|') === second.join('|')
        );
      }),
      { numRuns: 100 },
    );
  });

  it('mentions high rpm when that share is at least a fifth of a started trip', () => {
    fc.assert(
      fc.property(finite(4_000, 7_000), (peakRpm) => {
        const profile = emptyDriveProfile();
        profile.sampleCount = 10;
        profile.elapsedSeconds = 100;
        profile.highRpmSeconds = 40;
        const tips = offlineTips(profile, {
          distanceKm: 2,
          elapsedSeconds: 100,
          averageSpeedKmh: 60,
          currentSpeedKmh: 60,
          fuelEstimateLper100km: 7,
          peakRpm,
          averageRpm: 3000,
          averageLoadPercent: 40,
        });
        return tips.some((tip) => /HIGH RPM|NVH DRONE/.test(tip));
      }),
      { numRuns: 100 },
    );
  });

  it('mentions idle when stopped time is at least a fifth of a started trip', () => {
    fc.assert(
      fc.property(fc.double({ min: 0.25, max: 1, noNaN: true }), (share) => {
        const profile = emptyDriveProfile();
        profile.sampleCount = 8;
        profile.elapsedSeconds = 80;
        profile.idleSeconds = 80 * share;
        const text = offlineTips(profile, {
          distanceKm: 1,
          elapsedSeconds: 80,
          averageSpeedKmh: 20,
          currentSpeedKmh: 0,
          fuelEstimateLper100km: 8,
          peakRpm: 2000,
          averageRpm: 1200,
          averageLoadPercent: 20,
        }).join(' ');
        return text.includes('IDLE');
      }),
      { numRuns: 100 },
    );
  });

  it('keeps every timed share inside the elapsed window', () => {
    fc.assert(
      fc.property(fc.array(frameArb, { minLength: 1, maxLength: 30 }), (frames) => {
        const ordered = frames.map((frame, index) => ({ ...frame, timestamp: 1_000 + index * 500 }));
        let state = emptyDriveProfile();
        for (const frame of ordered) state = noteFrame(state, frame);
        const slack = 1e-9;
        return (
          state.idleSeconds <= state.elapsedSeconds + slack
          && state.highRpmSeconds <= state.elapsedSeconds + slack
          && state.lugSeconds <= state.elapsedSeconds + slack
          && state.cruiseSeconds <= state.elapsedSeconds + slack
          && state.harshThrottleCount >= 0
          && state.sampleCount === ordered.length
        );
      }),
      { numRuns: 100 },
    );
  });
});
