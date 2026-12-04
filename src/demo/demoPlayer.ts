import type { Frame } from '../trip/tripCalculator';

const TICK_MS = 500;

/**
 * Public URL of the bundled sample drive.
 * `base` defaults to Vite's BASE_URL so the file resolves under
 * `/retro-trip-computer/` on GitHub Pages and under `/` in local tests.
 */
export function sampleDriveUrl(base: string = import.meta.env.BASE_URL || '/'): string {
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}sample-drive.json`;
}

/**
 * Replays a sample drive at 2 Hz. Timestamps are rebased onto a monotonic
 * clock so looping (and a later switch to live OBD frames) never sends the
 * trip calculator backwards in time.
 */
export class DemoPlayer {
  private index = 0;
  private loop = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private playing = false;
  private baseTime = 0;

  constructor(
    private readonly sampleDrive: Frame[],
    private readonly onFrame: (frame: Frame) => void,
  ) {}

  start(): void {
    if (this.playing || this.sampleDrive.length === 0) return;
    this.playing = true;
    if (this.baseTime === 0) this.baseTime = Date.now();
    this.emit();
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.playing = false;
  }

  /**
   * Rewind to the first frame. Does not restart the interval: if playback
   * is running, the existing timer keeps ticking from the start.
   */
  reset(): void {
    this.index = 0;
    this.loop = 0;
    this.baseTime = Date.now();
    if (this.playing) this.emit();
  }

  private tick(): void {
    if (this.sampleDrive.length === 0) return;
    if (this.index >= this.sampleDrive.length - 1) {
      this.index = 0;
      this.loop += 1;
    } else {
      this.index += 1;
    }
    this.emit();
  }

  private emit(): void {
    const frame = this.sampleDrive[this.index];
    if (!frame) return;
    this.onFrame({ ...frame, timestamp: this.rebasedTimestamp(frame) });
  }

  private rebasedTimestamp(frame: Frame): number {
    const first = this.sampleDrive[0]?.timestamp ?? frame.timestamp;
    const last = this.sampleDrive[this.sampleDrive.length - 1]?.timestamp ?? first;
    const span = Math.max(0, last - first);
    const offset = frame.timestamp - first;
    return this.baseTime + offset + this.loop * (span + TICK_MS);
  }
}
