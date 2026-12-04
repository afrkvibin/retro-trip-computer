import type { TripState } from '../trip/tripCalculator';

/**
 * Assembles a plain-English trip summary string from a TripState snapshot.
 * The returned string is used as the user message in the LLM insights prompt.
 *
 * Required fields per Requirement 6.1:
 *   - average speed (km/h)
 *   - peak RPM (TripState has no averageRpm; peak RPM is used as the RPM reference)
 *   - average engine load (%)
 *   - total distance (km)
 *   - fuel estimate (L/100km)
 */
export function assembleSummary(state: TripState): string {
  const distance = state.distanceKm.toFixed(2);
  const avgSpeed = state.averageSpeedKmh.toFixed(1);
  const peakRpm = Math.round(state.peakRpm);
  const avgLoad = state.averageLoadPercent.toFixed(1);
  const fuelEst = state.fuelEstimateLper100km.toFixed(1);

  return (
    `Trip summary: total distance ${distance} km, ` +
    `average speed ${avgSpeed} km/h, ` +
    `peak RPM ${peakRpm}, ` +
    `average engine load ${avgLoad}%, ` +
    `fuel estimate ${fuelEst} L/100km.`
  );
}
