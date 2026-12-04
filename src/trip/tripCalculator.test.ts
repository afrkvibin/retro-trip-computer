import { describe, it, expect, beforeEach } from 'vitest';
import { TripCalculator, Frame } from './tripCalculator';

function makeFrame(timestamp: number, speedKmh: number, loadPercent = 50): Frame {
  return {
    timestamp,
    speedKmh,
    rpm: 2000,
    coolantCelsius: 90,
    loadPercent,
    throttlePercent: 30,
    fuelPercent: 70,
  };
}

describe('TripCalculator', () => {
  let calc: TripCalculator;

  beforeEach(() => {
    calc = new TripCalculator();
  });

  // Requirement 4.1: distanceKm starts at zero; first frame sets the reference but adds no delta
  it('first-frame baseline: distanceKm is 0 after a single frame', () => {
    const state = calc.processFrame(makeFrame(0, 60));
    expect(state.distanceKm).toBe(0);
  });

  // Requirement 4.3: average speed guard when elapsedSeconds is 0
  it('average speed guard: averageSpeedKmh is 0 after exactly one frame', () => {
    const state = calc.processFrame(makeFrame(0, 100));
    expect(state.averageSpeedKmh).toBe(0);
  });

  // Requirement 4.1: distance increases strictly after each subsequent frame
  it('monotone distance growth: distanceKm increases with each additional frame', () => {
    calc.processFrame(makeFrame(0, 60));
    const s1 = calc.processFrame(makeFrame(500, 60));
    const s2 = calc.processFrame(makeFrame(1000, 60));
    const s3 = calc.processFrame(makeFrame(1500, 60));

    expect(s1.distanceKm).toBeGreaterThan(0);
    expect(s2.distanceKm).toBeGreaterThan(s1.distanceKm);
    expect(s3.distanceKm).toBeGreaterThan(s2.distanceKm);
  });

  // Requirement 4.6: reset clears all accumulators; subsequent frames start fresh
  it('reset-then-reaccumulate: state resets to zero and accumulates fresh', () => {
    calc.processFrame(makeFrame(0, 60));
    calc.processFrame(makeFrame(500, 60));
    calc.processFrame(makeFrame(1000, 60));

    calc.reset();

    const afterReset = calc.getState();
    expect(afterReset.distanceKm).toBe(0);
    expect(afterReset.elapsedSeconds).toBe(0);
    expect(afterReset.averageSpeedKmh).toBe(0);
    expect(afterReset.fuelEstimateLper100km).toBe(0);

    // Now re-accumulate with the same frames
    calc.processFrame(makeFrame(0, 60));
    const s1 = calc.processFrame(makeFrame(500, 60));

    // After fresh accumulation, distance should equal 60 km/h × (500 ms / 3_600_000 ms/h)
    const expectedKm = 60 * (500 / 3_600_000);
    expect(s1.distanceKm).toBeCloseTo(expectedKm, 10);
  });

  // Requirement 4.5: fuel estimate formula: fuel_rate_lph = (load / 100) × 8.0
  it('fuel estimate formula: matches manual calculation', () => {
    // Frame 0: reference, no delta
    calc.processFrame(makeFrame(0, 60, 50));

    // Frame 1: Δt = 3600 s = 1 h; speed = 60 km/h; load = 50%
    // Δdistance = 60 km/h × 1 h = 60 km
    // fuel_rate_lph = (50/100) × 8.0 = 4.0 L/h
    // Δfuel = 4.0 L/h × 1 h = 4.0 L
    // fuelEstimate = (4.0 / 60) × 100 = 6.666... L/100km
    const dtMs = 3_600_000; // exactly 1 hour
    const state = calc.processFrame(makeFrame(dtMs, 60, 50));

    const expectedFuelRateLph = (50 / 100) * 8.0;        // 4.0
    const expectedDistanceKm = 60 * (dtMs / 3_600_000);  // 60
    const expectedFuelLiters = expectedFuelRateLph * (dtMs / 3_600_000); // 4.0
    const expectedEstimate = (expectedFuelLiters / expectedDistanceKm) * 100; // 6.666...

    expect(state.fuelEstimateLper100km).toBeCloseTo(expectedEstimate, 6);
  });

  // Requirement 4.5: fuel estimate returns 0 when distance is negligible
  it('fuel estimate: returns 0 when distanceKm is below threshold', () => {
    // Only one frame → distanceKm = 0, guard should return 0
    const state = calc.processFrame(makeFrame(0, 60, 80));
    expect(state.fuelEstimateLper100km).toBe(0);
  });

  // Requirement 4.2: elapsed time is computed correctly from timestamps
  it('elapsed time: equals difference between first and last frame timestamps', () => {
    calc.processFrame(makeFrame(1000, 60));
    calc.processFrame(makeFrame(2500, 60));
    const state = calc.processFrame(makeFrame(5000, 60));

    // elapsedSeconds = (5000 - 1000) / 1000 = 4 seconds
    expect(state.elapsedSeconds).toBeCloseTo(4, 9);
  });

  // Requirement 4.3: averageSpeedKmh = distanceKm / (elapsedSeconds / 3600) for multi-frame sequences
  it('average speed: equals distance / time for a multi-frame sequence', () => {
    calc.processFrame(makeFrame(0, 60));
    calc.processFrame(makeFrame(500, 60));
    const state = calc.processFrame(makeFrame(1000, 60));

    const { distanceKm, elapsedSeconds, averageSpeedKmh } = state;
    expect(elapsedSeconds).toBeGreaterThan(0);
    expect(averageSpeedKmh).toBeCloseTo(distanceKm / (elapsedSeconds / 3600), 9);
  });

  // maxSpeedKmh: records the highest speed seen across frames
  it('maxSpeedKmh: is 0 before any frames', () => {
    expect(calc.getState().maxSpeedKmh).toBe(0);
  });

  it('maxSpeedKmh: equals the speed of the single frame processed', () => {
    const state = calc.processFrame(makeFrame(0, 80));
    expect(state.maxSpeedKmh).toBe(80);
  });

  it('maxSpeedKmh: tracks the peak across frames with varying speeds', () => {
    calc.processFrame(makeFrame(0, 60));
    calc.processFrame(makeFrame(500, 120));
    calc.processFrame(makeFrame(1000, 90));
    const state = calc.processFrame(makeFrame(1500, 45));
    expect(state.maxSpeedKmh).toBe(120);
  });

  it('maxSpeedKmh: resets to 0 after reset()', () => {
    calc.processFrame(makeFrame(0, 60));
    calc.processFrame(makeFrame(500, 130));
    calc.reset();
    expect(calc.getState().maxSpeedKmh).toBe(0);
  });

  it('maxSpeedKmh: accumulates correctly after reset and re-use', () => {
    calc.processFrame(makeFrame(0, 100));
    calc.reset();
    calc.processFrame(makeFrame(0, 70));
    const state = calc.processFrame(makeFrame(500, 85));
    expect(state.maxSpeedKmh).toBe(85);
  });
});
