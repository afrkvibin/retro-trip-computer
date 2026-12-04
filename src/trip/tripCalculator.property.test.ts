import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import { TripCalculator, Frame } from './tripCalculator';

/**
 * Property 3: Trip distance accumulation under constant speed
 * Validates: Requirements 4.1, 4.7
 *
 * Tag: Feature: retro-trip-computer, Property 3: Trip distance accumulation under constant speed
 */
describe('TripCalculator property tests', () => {
  it('Property 3 — distance accumulation under constant speed', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 50 }),   // N: number of frames
        fc.integer({ min: 1, max: 200 }),  // S: speed in km/h
        fc.integer({ min: 100, max: 2000 }), // T: interval in ms
        (N, S, T) => {
          const baseTimestamp = 1_700_000_000_000;

          const frames: Frame[] = Array.from({ length: N }, (_, i) => ({
            timestamp: baseTimestamp + i * T,
            speedKmh: S,
            rpm: 2000,
            coolantCelsius: 90,
            loadPercent: 40,
            throttlePercent: 30,
            fuelPercent: 70,
          }));

          const calc = new TripCalculator();
          let state = calc.getState();
          for (const frame of frames) {
            state = calc.processFrame(frame);
          }

          // First frame sets baseline; N-1 intervals accumulate distance
          const expectedDistance = S * ((N - 1) * T / 3_600_000);
          const actual = state.distanceKm;

          // Allow 0.1% relative tolerance
          const relativeError = Math.abs(actual - expectedDistance) / expectedDistance;
          return relativeError < 0.001;
        }
      ),
      { numRuns: 100 }
    );
  });
});

/**
 * Property 4: Trip Calculator reset invariant
 * Validates: Requirements 4.6
 *
 * Tag: Feature: retro-trip-computer, Property 4: Trip Calculator reset invariant
 */
const frameSequenceArb = fc
  .array(
    fc.record({
      speedKmh: fc.integer({ min: 0, max: 200 }),
      loadPercent: fc.float({ min: 0, max: 100, noNaN: true }),
    }),
    { minLength: 1, maxLength: 20 }
  )
  .map(items =>
    items.map((item, i) => ({
      timestamp: 1_700_000_000_000 + i * 500,
      speedKmh: item.speedKmh,
      rpm: 2000,
      coolantCelsius: 90,
      loadPercent: item.loadPercent,
      throttlePercent: 30,
      fuelPercent: 70,
    }))
  );

describe('TripCalculator reset invariant', () => {
  it('Property 4 — reset makes calculator behave like a fresh instance', () => {
    fc.assert(
      fc.property(frameSequenceArb, frameSequenceArb, (seq1, seq2) => {
        // Calculator that processes seq1, resets, then processes seq2
        const calcReset = new TripCalculator();
        for (const frame of seq1) {
          calcReset.processFrame(frame);
        }
        calcReset.reset();
        let stateAfterReset = calcReset.getState();
        for (const frame of seq2) {
          stateAfterReset = calcReset.processFrame(frame);
        }

        // Fresh calculator that only processes seq2
        const calcFresh = new TripCalculator();
        let stateFresh = calcFresh.getState();
        for (const frame of seq2) {
          stateFresh = calcFresh.processFrame(frame);
        }

        const eps = 1e-9;
        return (
          Math.abs(stateAfterReset.distanceKm - stateFresh.distanceKm) < eps &&
          Math.abs(stateAfterReset.elapsedSeconds - stateFresh.elapsedSeconds) < eps &&
          Math.abs(stateAfterReset.averageSpeedKmh - stateFresh.averageSpeedKmh) < eps &&
          Math.abs(stateAfterReset.peakRpm - stateFresh.peakRpm) < eps &&
          Math.abs(stateAfterReset.averageLoadPercent - stateFresh.averageLoadPercent) < eps &&
          Math.abs(stateAfterReset.fuelEstimateLper100km - stateFresh.fuelEstimateLper100km) < eps &&
          Math.abs(stateAfterReset.currentSpeedKmh - stateFresh.currentSpeedKmh) < eps
        );
      }),
      { numRuns: 100 }
    );
  });
});

/**
 * Property 5: Average speed consistency
 * Validates: Requirements 4.3
 *
 * Tag: Feature: retro-trip-computer, Property 5: Average speed consistency
 */
const frameSequenceArb2 = fc
  .array(
    fc.integer({ min: 0, max: 200 }),
    { minLength: 2, maxLength: 50 }
  )
  .map(speeds =>
    speeds.map((speedKmh, i) => ({
      timestamp: 1_700_000_000_000 + i * 500,
      speedKmh,
      rpm: 2000,
      coolantCelsius: 90,
      loadPercent: 40,
      throttlePercent: 30,
      fuelPercent: 70,
    }))
  );

describe('TripCalculator average speed consistency', () => {
  it('Property 5 — averageSpeedKmh equals distanceKm / (elapsedSeconds / 3600)', () => {
    fc.assert(
      fc.property(frameSequenceArb2, (frames) => {
        const calc = new TripCalculator();
        let state = calc.getState();
        for (const frame of frames) {
          state = calc.processFrame(frame);
        }

        const { averageSpeedKmh, distanceKm, elapsedSeconds } = state;

        if (distanceKm === 0) {
          // All frames at speed 0 → average speed must be 0
          return averageSpeedKmh === 0;
        }

        // elapsedSeconds > 0 when at least 2 frames processed with 500 ms intervals
        const expectedAvgSpeed = distanceKm / (elapsedSeconds / 3600);
        const relativeError = Math.abs(averageSpeedKmh - expectedAvgSpeed) / expectedAvgSpeed;
        return relativeError < 1e-9;
      }),
      { numRuns: 100 }
    );
  });
});
