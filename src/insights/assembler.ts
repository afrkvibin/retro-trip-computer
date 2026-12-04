import type { TripState } from '../trip/tripCalculator';

/**
 * Plain-English trip summary sent to the insights model.
 * Includes average speed, average RPM, average engine load, peak RPM,
 * and total distance (Requirement 6.1), plus the fuel-use estimate.
 */
export function assembleSummary(state: TripState): string {
  const distance = state.distanceKm.toFixed(2);
  const avgSpeed = state.averageSpeedKmh.toFixed(1);
  const avgRpm = Math.round(state.averageRpm);
  const avgLoad = state.averageLoadPercent.toFixed(1);
  const peakRpm = Math.round(state.peakRpm);
  const fuelEst = state.fuelEstimateLper100km.toFixed(1);

  return (
    `Trip summary: total distance ${distance} km, ` +
    `average speed ${avgSpeed} km/h, ` +
    `average RPM ${avgRpm} rpm, ` +
    `average engine load ${avgLoad}%, ` +
    `peak RPM ${peakRpm} rpm, ` +
    `fuel estimate ${fuelEst} L/100km.`
  );
}
