import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import { assembleSummary } from './assembler';
import type { TripState } from '../trip/tripCalculator';

/**
 * Property 6: Insights assembler field completeness
 * Validates: Requirements 6.1
 *
 * Tag: Feature: retro-trip-computer, Property 6: Insights assembler field completeness
 */
const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

const tripStateArb: fc.Arbitrary<TripState> = fc.record({
  distanceKm: finite(0, 5_000),
  elapsedSeconds: finite(0, 100_000),
  averageSpeedKmh: finite(0, 300),
  currentSpeedKmh: finite(0, 300),
  fuelEstimateLper100km: finite(0, 40),
  peakRpm: finite(0, 9_000),
  averageRpm: finite(0, 8_000),
  averageLoadPercent: finite(0, 100),
});

describe('Insights assembler — Property 6: field completeness', () => {
  it('summary contains average speed, average RPM, average load, peak RPM, and distance', () => {
    fc.assert(
      fc.property(tripStateArb, (state) => {
        const summary = assembleSummary(state);
        return (
          summary.includes(`total distance ${state.distanceKm.toFixed(2)} km`) &&
          summary.includes(`average speed ${state.averageSpeedKmh.toFixed(1)} km/h`) &&
          summary.includes(`average RPM ${Math.round(state.averageRpm)} rpm`) &&
          summary.includes(`average engine load ${state.averageLoadPercent.toFixed(1)}%`) &&
          summary.includes(`peak RPM ${Math.round(state.peakRpm)} rpm`)
        );
      }),
      { numRuns: 100 },
    );
  });
});
