import { describe, it, expect } from 'vitest';
import { parsePID } from './pidParser';

// ---------------------------------------------------------------------------
// PID 010D — Vehicle speed (km/h)
// ---------------------------------------------------------------------------
describe('parsePID 010D (vehicle speed)', () => {
  it('decodes a valid response to the correct speed in km/h', () => {
    // 0x3C = 60 → 60 km/h
    const result = parsePID('010D', '41 0D 3C');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.pid).toBe('010D');
      expect(result.value).toBe(60);
    }
  });

  it('returns an error for a truncated response (missing data byte)', () => {
    const result = parsePID('010D', '41 0D');
    expect(result.ok).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// PID 010C — Engine RPM
// ---------------------------------------------------------------------------
describe('parsePID 010C (engine RPM)', () => {
  it('decodes a valid response to the correct RPM', () => {
    // (0x1A * 256 + 0xF8) / 4 = (26 * 256 + 248) / 4 = 6904 / 4 = 1726 rpm
    const result = parsePID('010C', '41 0C 1A F8');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.pid).toBe('010C');
      expect(result.value).toBe(1726);
    }
  });

  it('returns an error for a response with only one data byte (RPM requires two)', () => {
    const result = parsePID('010C', '41 0C 1A');
    expect(result.ok).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// PID 0105 — Coolant temperature (°C)
// ---------------------------------------------------------------------------
describe('parsePID 0105 (coolant temperature)', () => {
  it('decodes a valid response to the correct temperature in °C', () => {
    // 0x7B = 123 → 123 − 40 = 83 °C
    const result = parsePID('0105', '41 05 7B');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.pid).toBe('0105');
      expect(result.value).toBe(83);
    }
  });

  it('returns an error for an empty string', () => {
    const result = parsePID('0105', '');
    expect(result.ok).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// PID 0104 — Engine load (%)
// ---------------------------------------------------------------------------
describe('parsePID 0104 (engine load)', () => {
  it('decodes a valid response to 100.0 % when byte is 0xFF', () => {
    // (255 * 100) / 255 = 100.0 %
    const result = parsePID('0104', '41 04 FF');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.pid).toBe('0104');
      expect(result.value).toBe(100.0);
    }
  });

  it('returns an error when the data token is non-hex', () => {
    const result = parsePID('0104', '41 04 ZZ');
    expect(result.ok).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// PID 0111 — Throttle position (%)
// ---------------------------------------------------------------------------
describe('parsePID 0111 (throttle position)', () => {
  it('decodes a valid response to ~50.2 % when byte is 0x80', () => {
    // (128 * 100) / 255 = 50.196… → 50.2 %
    const result = parsePID('0111', '41 11 80');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.pid).toBe('0111');
      expect(result.value).toBe(50.2);
    }
  });

  it('returns an error when the service byte is wrong', () => {
    // Service byte should be "41", not "42"
    const result = parsePID('0111', '42 11 80');
    expect(result.ok).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// PID 012F — Fuel level (%)
// ---------------------------------------------------------------------------
describe('parsePID 012F (fuel level)', () => {
  it('decodes a valid response to ~25.1 % when byte is 0x40', () => {
    // (64 * 100) / 255 = 25.098… → 25.1 %
    const result = parsePID('012F', '41 2F 40');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.pid).toBe('012F');
      expect(result.value).toBe(25.1);
    }
  });

  it('returns an error for a response with a mismatched PID echo byte', () => {
    // PID echo should be "2F" for 012F, not "04"
    const result = parsePID('012F', '41 04 40');
    expect(result.ok).toBe(false);
  });
});
