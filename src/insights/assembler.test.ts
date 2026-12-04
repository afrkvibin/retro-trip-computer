import { describe, it, expect } from 'vitest';
import { assembleSummary } from './assembler';
import type { TripState } from '../trip/tripCalculator';

function trip(overrides: Partial<TripState> = {}): TripState {
  return {
    distanceKm: 15.75,
    elapsedSeconds: 900,
    averageSpeedKmh: 63.0,
    currentSpeedKmh: 80.0,
    fuelEstimateLper100km: 7.2,
    peakRpm: 4500,
    averageRpm: 2180,
    averageLoadPercent: 42.3,
    ...overrides,
  };
}

describe('assembleSummary', () => {
  it('contains each required metric value', () => {
    const state = trip();
    const result = assembleSummary(state);

    expect(result).toContain('15.75');
    expect(result).toContain('63.0');
    expect(result).toContain('2180');
    expect(result).toContain('42.3');
    expect(result).toContain('4500');
    expect(result).toContain('7.2');

    expect(result).toContain('total distance 15.75 km');
    expect(result).toContain('average speed 63.0 km/h');
    expect(result).toContain('average RPM 2180 rpm');
    expect(result).toContain('average engine load 42.3%');
    expect(result).toContain('peak RPM 4500 rpm');
  });

  it('formats a zeroed trip without dropping fields', () => {
    const result = assembleSummary(trip({
      distanceKm: 0,
      elapsedSeconds: 0,
      averageSpeedKmh: 0,
      currentSpeedKmh: 0,
      fuelEstimateLper100km: 0,
      peakRpm: 0,
      averageRpm: 0,
      averageLoadPercent: 0,
    }));

    expect(result).toContain('total distance 0.00 km');
    expect(result).toContain('average speed 0.0 km/h');
    expect(result).toContain('average RPM 0 rpm');
    expect(result).toContain('average engine load 0.0%');
    expect(result).toContain('peak RPM 0 rpm');
    expect(result).toContain('0.00');
    expect(result).toContain('0.0');
  });

  it('reads as a plain-English trip summary', () => {
    const result = assembleSummary(trip({
      distanceKm: 42.5,
      averageSpeedKmh: 85,
      averageRpm: 2400,
      averageLoadPercent: 55.7,
      peakRpm: 5200,
      fuelEstimateLper100km: 8.5,
    }));

    expect(result).toMatch(/trip summary/i);
    expect(result).toContain('km');
    expect(result).toContain('%');
    expect(result).toContain('RPM');
    expect(result).toContain('L/100km');
  });
});
