import { describe, it, expect } from 'vitest';
import { assembleSummary } from './assembler';
import type { TripState } from '../trip/tripCalculator';

describe('assembleSummary', () => {
  it('should include all required metrics in the assembled string', () => {
    const state: TripState = {
      distanceKm: 15.75,
      elapsedSeconds: 900,
      averageSpeedKmh: 63.0,
      currentSpeedKmh: 80.0,
      fuelEstimateLper100km: 7.2,
      peakRpm: 4500,
      averageLoadPercent: 42.3,
    };

    const result = assembleSummary(state);

    // Assert that the string contains each required metric value
    expect(result).toContain('15.75'); // distance
    expect(result).toContain('63.0');  // average speed
    expect(result).toContain('4500');  // peak RPM
    expect(result).toContain('42.3');  // average load
    expect(result).toContain('7.2');   // fuel estimate
  });

  it('should format metrics correctly', () => {
    const state: TripState = {
      distanceKm: 0.0,
      elapsedSeconds: 0,
      averageSpeedKmh: 0.0,
      currentSpeedKmh: 0.0,
      fuelEstimateLper100km: 0.0,
      peakRpm: 0,
      averageLoadPercent: 0.0,
    };

    const result = assembleSummary(state);

    // Assert that zero values are formatted correctly
    expect(result).toContain('0.00'); // distance (2 decimal places)
    expect(result).toContain('0.0');  // appears in avg speed, avg load, fuel estimate (1 decimal place)
    expect(result).toContain('0');    // peak RPM (integer)
  });

  it('should produce a plain-English summary string', () => {
    const state: TripState = {
      distanceKm: 42.5,
      elapsedSeconds: 1800,
      averageSpeedKmh: 85.0,
      currentSpeedKmh: 90.0,
      fuelEstimateLper100km: 8.5,
      peakRpm: 5200,
      averageLoadPercent: 55.7,
    };

    const result = assembleSummary(state);

    // Assert that the result is a coherent string with appropriate connecting words
    expect(result).toMatch(/trip summary/i);
    expect(result).toContain('km');
    expect(result).toContain('%');
    expect(result).toContain('RPM');
    expect(result).toContain('L/100km');
  });
});
