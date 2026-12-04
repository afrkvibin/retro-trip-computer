export interface Frame {
  timestamp: number;      // Unix ms
  speedKmh: number;
  rpm: number;
  coolantCelsius: number;
  loadPercent: number;
  throttlePercent: number;
  fuelPercent: number;
}

export interface TripState {
  distanceKm: number;
  elapsedSeconds: number;
  averageSpeedKmh: number;
  currentSpeedKmh: number;
  maxSpeedKmh: number;
  fuelEstimateLper100km: number;
  peakRpm: number;
  /** Mean engine speed across frames in the current trip. */
  averageRpm: number;
  averageLoadPercent: number;
}

export class TripCalculator {
  private referenceTimestamp: number | null = null;
  private lastTimestamp: number | null = null;
  private distanceKm: number = 0;
  private accumulatedLitres: number = 0;
  private peakRpm: number = 0;
  private maxSpeedKmh: number = 0;
  private loadSum: number = 0;
  private rpmSum: number = 0;
  private frameCount: number = 0;
  private currentSpeedKmh: number = 0;

  constructor() {}

  processFrame(frame: Frame): TripState {
    this.currentSpeedKmh = frame.speedKmh;
    if (frame.speedKmh > this.maxSpeedKmh) {
      this.maxSpeedKmh = frame.speedKmh;
    }

    if (this.referenceTimestamp === null) {
      // First frame: set reference timestamp, no distance delta
      this.referenceTimestamp = frame.timestamp;
      this.lastTimestamp = frame.timestamp;
      this.frameCount = 1;
      this.loadSum = frame.loadPercent;
      this.rpmSum = frame.rpm;
      this.peakRpm = frame.rpm;
    } else {
      const dtMs = frame.timestamp - this.lastTimestamp!;

      // Accumulate distance: Δdistance = speedKmh × (Δt_ms / 3_600_000)
      const deltaDistance = frame.speedKmh * (dtMs / 3_600_000);
      this.distanceKm += deltaDistance;

      // Accumulate fuel: fuel_rate_lph = (loadPercent / 100) × 8.0
      const fuelRateLph = (frame.loadPercent / 100) * 8.0;
      const deltaFuel = fuelRateLph * (dtMs / 3_600_000);
      this.accumulatedLitres += deltaFuel;

      this.lastTimestamp = frame.timestamp;
      this.frameCount += 1;
      this.loadSum += frame.loadPercent;
      this.rpmSum += frame.rpm;

      if (frame.rpm > this.peakRpm) {
        this.peakRpm = frame.rpm;
      }
    }

    return this.getState();
  }

  reset(): void {
    this.referenceTimestamp = null;
    this.lastTimestamp = null;
    this.distanceKm = 0;
    this.accumulatedLitres = 0;
    this.peakRpm = 0;
    this.maxSpeedKmh = 0;
    this.loadSum = 0;
    this.rpmSum = 0;
    this.currentSpeedKmh = 0;
    this.frameCount = 0;
  }

  getState(): TripState {
    const elapsedSeconds =
      this.referenceTimestamp !== null && this.lastTimestamp !== null
        ? (this.lastTimestamp - this.referenceTimestamp) / 1000
        : 0;

    const averageSpeedKmh =
      elapsedSeconds === 0
        ? 0
        : this.distanceKm / (elapsedSeconds / 3600);

    const fuelEstimateLper100km =
      this.distanceKm < 0.001
        ? 0
        : (this.accumulatedLitres / this.distanceKm) * 100;

    const averageLoadPercent =
      this.frameCount === 0 ? 0 : this.loadSum / this.frameCount;

    const averageRpm = this.frameCount === 0 ? 0 : this.rpmSum / this.frameCount;

    return {
      distanceKm: this.distanceKm,
      elapsedSeconds,
      averageSpeedKmh,
      currentSpeedKmh: this.currentSpeedKmh,
      maxSpeedKmh: this.maxSpeedKmh,
      fuelEstimateLper100km,
      peakRpm: this.peakRpm,
      averageRpm,
      averageLoadPercent,
    };
  }
}
