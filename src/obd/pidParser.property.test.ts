import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import { parsePID, encodePID, type PIDCode } from './pidParser';

/**
 * Property 1: PID Parser round-trip
 * Validates: Requirements 3.8
 *
 * For each PID, generate raw byte values within the valid range, encode to an
 * ELM327 hex string, then parse back and assert the value matches what the
 * formula produces from those bytes — within each PID's inherent precision.
 *
 * Tag: Feature: retro-trip-computer, Property 1: PID Parser round-trip
 */
describe('PID Parser — Property 1: round-trip', () => {

  it('010D (speed): single byte A round-trips exactly', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 255 }),
        (a) => {
          const encoded = encodePID('010D', a);
          const result = parsePID('010D', encoded);
          if (!result.ok) return false;
          // Formula: value = A, so exact integer match
          return result.value === a;
        },
      ),
      { numRuns: 100 },
    );
  });

  it('010C (RPM): two-byte (A,B) round-trips within 0.25 rpm precision', () => {
    // Raw ELM327 word is 0–65535; formula is ((A*256)+B)/4, so precision is 0.25 rpm.
    // Generate the raw 16-bit word directly to stay in-range.
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 65535 }),
        (raw16) => {
          const expectedValue = raw16 / 4;          // what the formula will produce
          const encoded = encodePID('010C', expectedValue);
          const result = parsePID('010C', encoded);
          if (!result.ok) return false;
          return Math.abs(result.value - expectedValue) <= 0.25;
        },
      ),
      { numRuns: 100 },
    );
  });

  it('0105 (coolant temp): single byte A round-trips exactly', () => {
    // Formula: value = A − 40; A ∈ 0–255 → value ∈ −40–215.
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 255 }),
        (a) => {
          const expectedValue = a - 40;
          const encoded = encodePID('0105', expectedValue);
          const result = parsePID('0105', encoded);
          if (!result.ok) return false;
          return result.value === expectedValue;
        },
      ),
      { numRuns: 100 },
    );
  });

  // The three percent PIDs share the same formula: round((A×100)/255, 1 dp).
  // Because encoding clamps back to an integer byte, the round-trip precision
  // is limited to ~0.4 % (the step size of 100/255).  We allow ≤ 0.1 rounding
  // tolerance on top to stay within spec.
  const percentPIDs: PIDCode[] = ['0104', '0111', '012F'];

  for (const pid of percentPIDs) {
    it(`${pid} (percent): single byte A round-trips within 0.1 % precision`, () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 0, max: 255 }),
          (a) => {
            // Compute what parsePID will return for this byte directly.
            const expectedValue = Math.round((a * 100) / 255 * 10) / 10;
            const encoded = encodePID(pid, expectedValue);
            const result = parsePID(pid, encoded);
            if (!result.ok) return false;
            return Math.abs(result.value - expectedValue) <= 0.1;
          },
        ),
        { numRuns: 100 },
      );
    });
  }
});

/**
 * Property 2: PID Parser error handling
 * Validates: Requirements 3.7
 *
 * For every PID, feed arbitrary strings (including empty and whitespace-only
 * strings) into parsePID and assert that the function never throws — the
 * return value must always be a ParseSuccess or ParseError object with a
 * boolean `ok` property.
 *
 * Tag: Feature: retro-trip-computer, Property 2: PID Parser error handling
 */
describe('PID Parser — Property 2: error handling (never throws)', () => {
  const allPIDs: PIDCode[] = ['010D', '010C', '0105', '0104', '0111', '012F'];

  for (const pid of allPIDs) {
    it(`${pid}: parsePID never throws on arbitrary strings`, () => {
      fc.assert(
        fc.property(
          fc.oneof(fc.string(), fc.constant(''), fc.constant('   ')),
          (arbitraryString) => {
            let result: ReturnType<typeof parsePID>;
            try {
              result = parsePID(pid, arbitraryString);
            } catch {
              // Any thrown exception is a property violation.
              return false;
            }
            // Result must be an object with a boolean `ok` field.
            return (
              result !== null &&
              typeof result === 'object' &&
              typeof result.ok === 'boolean'
            );
          },
        ),
        { numRuns: 100 },
      );
    });
  }
});
