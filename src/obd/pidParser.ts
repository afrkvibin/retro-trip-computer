export type PIDCode = '010D' | '010C' | '0105' | '0104' | '0111' | '012F';

export type ParseSuccess = { ok: true; pid: PIDCode; value: number };
export type ParseError   = { ok: false; pid: PIDCode | null; reason: string };
export type ParseResult  = ParseSuccess | ParseError;

// PID metadata: number of data bytes expected after the service+PID echo.
const PID_DATA_BYTES: Record<PIDCode, number> = {
  '010D': 1,
  '010C': 2,
  '0105': 1,
  '0104': 1,
  '0111': 1,
  '012F': 1,
};

// The PID byte as it appears in the ELM327 echo (second token in the response).
const PID_ECHO_BYTE: Record<PIDCode, string> = {
  '010D': '0D',
  '010C': '0C',
  '0105': '05',
  '0104': '04',
  '0111': '11',
  '012F': '2F',
};

function err(pid: PIDCode | null, reason: string): ParseError {
  return { ok: false, pid, reason };
}

function ok(pid: PIDCode, value: number): ParseSuccess {
  return { ok: true, pid, value };
}

/**
 * Decode a raw ELM327 response string for the given PID.
 *
 * Expected format: "41 0D 3C\r\n>" (service byte, PID echo, data bytes, optional whitespace/prompt).
 * Returns ParseSuccess on success or ParseError on any malformed/unrecognised input.
 * Never throws.
 */
export function parsePID(pid: PIDCode, raw: string): ParseResult {
  try {
    if (!raw || typeof raw !== 'string') {
      return err(pid, 'Empty or non-string input');
    }

    // Strip trailing prompt characters and whitespace, then split on whitespace.
    const tokens = raw
      .replace(/>/g, '')
      .trim()
      .split(/\s+/)
      .filter(t => t.length > 0);

    if (tokens.length < 2) {
      return err(pid, 'Response too short — fewer than 2 tokens');
    }

    // Validate service byte: must be '41' (mode 0x01 response).
    if (tokens[0].toUpperCase() !== '41') {
      return err(pid, `Unexpected service byte: ${tokens[0]}`);
    }

    // Validate PID echo byte.
    if (tokens[1].toUpperCase() !== PID_ECHO_BYTE[pid]) {
      return err(pid, `PID echo mismatch: expected ${PID_ECHO_BYTE[pid]}, got ${tokens[1]}`);
    }

    const expectedDataBytes = PID_DATA_BYTES[pid];
    const dataTokens = tokens.slice(2);

    if (dataTokens.length < expectedDataBytes) {
      return err(pid, `Insufficient data bytes: expected ${expectedDataBytes}, got ${dataTokens.length}`);
    }

    // Parse each data token as a hex byte.
    const dataBytes: number[] = [];
    for (let i = 0; i < expectedDataBytes; i++) {
      const token = dataTokens[i];
      if (!/^[0-9A-Fa-f]{1,2}$/.test(token)) {
        return err(pid, `Non-hex data token: ${token}`);
      }
      const byte = parseInt(token, 16);
      if (byte < 0 || byte > 255) {
        return err(pid, `Data byte out of range: ${byte}`);
      }
      dataBytes.push(byte);
    }

    return applyFormula(pid, dataBytes);
  } catch {
    return err(pid, 'Unexpected error during parsing');
  }
}

function applyFormula(pid: PIDCode, bytes: number[]): ParseResult {
  const A = bytes[0];
  const B = bytes[1]; // may be undefined for single-byte PIDs

  switch (pid) {
    case '010D': {
      // Vehicle speed: A, range 0–255 km/h
      return ok(pid, A);
    }
    case '010C': {
      // Engine RPM: ((A×256)+B)/4, range 0–16383.75
      if (B === undefined) return err(pid, 'RPM requires 2 data bytes');
      const rpm = ((A * 256) + B) / 4;
      return ok(pid, rpm);
    }
    case '0105': {
      // Coolant temperature: A−40, range −40–215 °C
      const temp = A - 40;
      return ok(pid, temp);
    }
    case '0104':
    case '0111':
    case '012F': {
      // Percent value: (A×100)/255 rounded to 1 dp, range 0–100
      const pct = Math.round((A * 100) / 255 * 10) / 10;
      return ok(pid, pct);
    }
  }
}

/**
 * Encode a numeric value back to the ELM327 hex response format for a given PID.
 * Used for round-trip testing only; not called in the production flow.
 */
export function encodePID(pid: PIDCode, value: number): string {
  switch (pid) {
    case '010D': {
      // Single byte A = value (clamped to 0–255, integer)
      const A = Math.max(0, Math.min(255, Math.round(value)));
      return `41 0D ${hex2(A)}`;
    }
    case '010C': {
      // RPM: A,B where (A*256+B) = round(value*4), clamped to 0–65535
      const raw = Math.max(0, Math.min(65535, Math.round(value * 4)));
      const A = (raw >> 8) & 0xFF;
      const B = raw & 0xFF;
      return `41 0C ${hex2(A)} ${hex2(B)}`;
    }
    case '0105': {
      // Coolant temp: A = value + 40 (clamped so A stays 0–255)
      const A = Math.max(0, Math.min(255, Math.round(value + 40)));
      return `41 05 ${hex2(A)}`;
    }
    case '0104': {
      const A = Math.max(0, Math.min(255, Math.round((value * 255) / 100)));
      return `41 04 ${hex2(A)}`;
    }
    case '0111': {
      const A = Math.max(0, Math.min(255, Math.round((value * 255) / 100)));
      return `41 11 ${hex2(A)}`;
    }
    case '012F': {
      const A = Math.max(0, Math.min(255, Math.round((value * 255) / 100)));
      return `41 2F ${hex2(A)}`;
    }
  }
}

function hex2(n: number): string {
  return n.toString(16).toUpperCase().padStart(2, '0');
}
