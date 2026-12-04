import type { Frame, TripState } from '../trip/tripCalculator';

/** RPM at or above this counts as a high-rev share of the trip. */
export const HIGH_RPM = 3500;
/** RPM below this, with load and road speed, counts as lugging. */
export const LUG_RPM = 1500;
export const LUG_LOAD = 45;
/** Below this speed the frame is idle. */
export const IDLE_KMH = 2;
export const CRUISE_LO_KMH = 70;
export const CRUISE_HI_KMH = 115;
/** Throttle rise (percentage points) inside one interval that counts as harsh. */
export const HARSH_THROTTLE_DELTA = 28;
/** Ignore gaps longer than this so a mode switch does not inflate the shares. */
const MAX_DT_SECONDS = 2;

export interface DriveProfile {
  elapsedSeconds: number;
  idleSeconds: number;
  highRpmSeconds: number;
  lugSeconds: number;
  cruiseSeconds: number;
  harshThrottleCount: number;
  maxThrottlePercent: number;
  lastThrottlePercent: number;
  lastTimestamp: number | null;
  coolantStartCelsius: number | null;
  coolantNowCelsius: number;
  sampleCount: number;
}

export function emptyDriveProfile(): DriveProfile {
  return {
    elapsedSeconds: 0,
    idleSeconds: 0,
    highRpmSeconds: 0,
    lugSeconds: 0,
    cruiseSeconds: 0,
    harshThrottleCount: 0,
    maxThrottlePercent: 0,
    lastThrottlePercent: 0,
    lastTimestamp: null,
    coolantStartCelsius: null,
    coolantNowCelsius: 0,
    sampleCount: 0,
  };
}

/**
 * Fold one telemetry frame into the running profile.
 * The first frame only records a baseline; later frames add a capped time delta.
 */
export function noteFrame(profile: DriveProfile, frame: Frame): DriveProfile {
  const dt = profile.lastTimestamp === null
    ? 0
    : Math.min(MAX_DT_SECONDS, Math.max(0, (frame.timestamp - profile.lastTimestamp) / 1000));

  const harsh = dt > 0 && frame.throttlePercent - profile.lastThrottlePercent >= HARSH_THROTTLE_DELTA
    ? profile.harshThrottleCount + 1
    : profile.harshThrottleCount;

  return {
    elapsedSeconds: profile.elapsedSeconds + dt,
    idleSeconds: profile.idleSeconds + (frame.speedKmh < IDLE_KMH ? dt : 0),
    highRpmSeconds: profile.highRpmSeconds + (frame.rpm >= HIGH_RPM ? dt : 0),
    lugSeconds: profile.lugSeconds + (
      frame.rpm > 0 && frame.rpm < LUG_RPM && frame.loadPercent >= LUG_LOAD && frame.speedKmh >= 15
        ? dt
        : 0
    ),
    cruiseSeconds: profile.cruiseSeconds + (
      frame.speedKmh >= CRUISE_LO_KMH && frame.speedKmh <= CRUISE_HI_KMH && frame.throttlePercent < 45
        ? dt
        : 0
    ),
    harshThrottleCount: harsh,
    maxThrottlePercent: Math.max(profile.maxThrottlePercent, finiteOrZero(frame.throttlePercent)),
    lastThrottlePercent: finiteOrZero(frame.throttlePercent),
    lastTimestamp: frame.timestamp,
    coolantStartCelsius: profile.coolantStartCelsius ?? frame.coolantCelsius,
    coolantNowCelsius: frame.coolantCelsius,
    sampleCount: profile.sampleCount + 1,
  };
}

/**
 * Terse retro tips from the drive profile and trip totals.
 * Deterministic. Does not call the network. At least two lines once a trip has started,
 * and a collecting message before that.
 */
export function offlineTips(profile: DriveProfile, trip: TripState): string[] {
  if (profile.sampleCount < 2 || profile.elapsedSeconds < 1) {
    return ['COLLECTING TRIP DATA.', 'LOCAL RULES. NO NETWORK.'];
  }

  const elapsed = profile.elapsedSeconds;
  const tips: string[] = [];
  const idleShare = profile.idleSeconds / elapsed;
  const highShare = profile.highRpmSeconds / elapsed;
  const lugShare = profile.lugSeconds / elapsed;
  const cruiseShare = profile.cruiseSeconds / elapsed;

  if (idleShare >= 0.2) {
    tips.push(`IDLE ${percent(idleShare)}. CUT STOPS.`);
  }
  if (highShare >= 0.2) {
    tips.push(`HIGH RPM ${percent(highShare)}. SHORT SHIFT.`);
    tips.push(`NVH DRONE. PEAK ${Math.round(trip.peakRpm)} RPM.`);
  } else if (trip.peakRpm >= 4500) {
    tips.push(`NVH SPIKE. PEAK ${Math.round(trip.peakRpm)} RPM.`);
  }
  if (lugShare >= 0.12) {
    tips.push('LUG AT LOW RPM. DOWNSHIFT.');
    tips.push('NVH BOOM. LOAD UNDER 1500.');
  }
  if (profile.harshThrottleCount >= 2 || profile.maxThrottlePercent >= 80) {
    tips.push('HARSH THROTTLE. ROLL ON.');
  }

  const coolant = profile.coolantNowCelsius;
  if (coolant < 70) {
    tips.push(`COOLANT ${Math.round(coolant)} C. STILL WARMING.`);
  } else if (coolant >= 105) {
    tips.push(`COOLANT ${Math.round(coolant)} C. RUNNING HOT.`);
  }

  if (cruiseShare >= 0.35 && trip.fuelEstimateLper100km > 0) {
    tips.push(`CRUISE HOLD. ${trip.fuelEstimateLper100km.toFixed(1)} L/100.`);
  } else if (trip.averageSpeedKmh >= 90 && trip.fuelEstimateLper100km >= 8) {
    tips.push(`FAST CRUISE. ${trip.fuelEstimateLper100km.toFixed(1)} L/100.`);
  } else if (
    trip.distanceKm >= 0.2
    && trip.fuelEstimateLper100km > 0
    && trip.fuelEstimateLper100km < 7
    && trip.averageSpeedKmh >= 40
  ) {
    tips.push(`EASY PACE. ${trip.fuelEstimateLper100km.toFixed(1)} L/100.`);
  }

  const hasNvh = tips.some((tip) => tip.startsWith('NVH'));
  if (!hasNvh) {
    if (trip.averageRpm > 0 && trip.averageRpm < 1600 && trip.averageLoadPercent >= 40) {
      tips.push('NVH LUG. RPM LOW FOR LOAD.');
    } else {
      tips.push('NVH QUIET. NO STEADY DRONE.');
    }
  }
  if (tips.length < 2) {
    tips.push('STYLE SMOOTH. HOLD THE LINE.');
  }

  return tips.slice(0, 5);
}

function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

function finiteOrZero(value: number): number {
  return Number.isFinite(value) ? value : 0;
}
