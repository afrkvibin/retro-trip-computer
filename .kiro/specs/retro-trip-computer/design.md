# Design Document

## Overview

The Retro Trip Computer is a React + Vite + TypeScript single-page application that replicates the aesthetic of a 1990s car dashboard computer. It operates in two modes: Demo Mode (default), which replays a bundled JSON sample drive at 2 Hz, and Live Mode, which connects to an ELM327 BLE OBD-II adapter via the Web Bluetooth API and polls PIDs in real time.

The app is a pure static site — no server required. All logic runs in the browser. The Insights panel is the only feature that makes an external network call (to an LLM API), and that call is opt-in and key-gated.

**Key design goals for a two-day hackathon sprint:**

- Minimal dependencies; favour well-understood patterns over clever abstractions.
- All business logic (PID parsing, trip calculation) lives in pure TypeScript modules so it is straightforward to unit- and property-test without React.
- UI components are thin wrappers that read from a central Zustand store; they carry no business logic of their own.
- The module boundary (`obd/`, `trip/`, `ui/`, `insights/`) is enforced by directory structure, not a build plugin.

---

## Architecture

The app follows a unidirectional data flow: a telemetry source (Demo or Live) emits `Frame` objects → the `TripCalculator` accumulates them → a Zustand store holds the current `AppState` → React UI components subscribe and re-render.

```mermaid
flowchart TD
    subgraph Sources
        DEMO["Demo Player\n(setInterval @ 2 Hz)"]
        LIVE["OBD Manager\n(Web Bluetooth)"]
    end

    subgraph obd/
        PARSER["PID Parser"]
        OBD_MGR["OBD Manager"]
    end

    subgraph trip/
        CALC["Trip Calculator"]
    end

    subgraph store/
        STORE["Zustand AppStore"]
    end

    subgraph ui/
        DASH["Dashboard"]
        GAUGES["Gauge Components"]
        MSG["Message Line"]
        INSIGHTS["Insights Panel"]
    end

    subgraph insights/
        ASSEMBLY["Insights Assembler"]
        LLM["LLM Client"]
    end

    DEMO -->|Frame| CALC
    LIVE --> PARSER
    PARSER -->|ParsedPID| OBD_MGR
    OBD_MGR -->|Frame| CALC
    CALC -->|TripState| STORE
    STORE -->|state| DASH
    DASH --> GAUGES
    DASH --> MSG
    DASH --> INSIGHTS
    INSIGHTS --> ASSEMBLY
    ASSEMBLY --> LLM
    LLM -->|InsightResult| STORE
```

**Technology choices:**

| Concern | Choice | Rationale |
|---|---|---|
| Framework | React 18 + Vite | Standard for static SPAs; fast HMR during dev |
| Language | TypeScript 5 | Type-safe PID formulas and store shapes |
| State | Zustand | Minimal boilerplate; works without providers |
| Testing | Vitest + fast-check | Co-located with Vite config; fast-check for PBT |
| Styling | CSS Modules or plain CSS | No runtime overhead; retro aesthetic is hand-crafted |
| Deployment | `vite build` → static files | Works on GitHub Pages, Netlify, etc. |

---

## Components and Interfaces

### Module: `src/obd/`

**`pidParser.ts`** — Pure functions that decode ELM327 hex responses.

```typescript
export type PIDCode = '010D' | '010C' | '0105' | '0104' | '0111' | '012F';

export type ParseSuccess = { ok: true; pid: PIDCode; value: number };
export type ParseError   = { ok: false; pid: PIDCode | null; reason: string };
export type ParseResult  = ParseSuccess | ParseError;

// Decode a raw ELM327 response string for the given PID.
export function parsePID(pid: PIDCode, raw: string): ParseResult;

// Encode a numeric value back to the ELM327 hex response format for a given PID.
// Used for round-trip tests only; not called in production flow.
export function encodePID(pid: PIDCode, value: number): string;
```

Parsing rules per PID:

| PID | Formula | Range |
|---|---|---|
| 010D | `A` | 0–255 km/h |
| 010C | `((A×256)+B)/4` | 0–16383.75 rpm |
| 0105 | `A−40` | −40–215 °C |
| 0104 | `(A×100)/255` rounded to 1 dp | 0–100 % |
| 0111 | `(A×100)/255` rounded to 1 dp | 0–100 % |
| 012F | `(A×100)/255` rounded to 1 dp | 0–100 % |

The raw string format expected from ELM327: `"41 0D 3C\r\n>"` (service 0x41 response, PID byte(s), data byte(s), optional whitespace and prompt). The parser strips the service and PID echo bytes, then extracts the data byte(s).

**`obdManager.ts`** — Manages the Web Bluetooth connection lifecycle.

```typescript
export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'lost';

export interface OBDManager {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  onFrame(callback: (frame: Frame) => void): void;
  getConnectionState(): ConnectionState;
}
```

The OBD manager:
1. Calls `navigator.bluetooth.requestDevice` filtered to optional services including the common ELM327 BLE UART service (`0000fff0-0000-1000-8000-00805f9b34fb`).
2. Gets the GATT server, primary service, then write (`0000fff2`) and notify (`0000fff1`) characteristics.
3. Sends initialisation commands (`ATZ`, `ATE0`, `ATL0`, `ATSP0`) over the write characteristic, waiting for `"OK"` or `"ELM327"` in the notify stream before proceeding.
4. Polls PIDs in sequence (010D → 010C → 0105 → 0104 → 0111 → 012F) by writing each `"<PID>\r"` command and waiting for the `">"` prompt in the response buffer.
5. Assembles a `Frame` from each complete poll cycle and invokes registered callbacks.
6. Listens for `gattserverdisconnected` events and updates `ConnectionState` to `'lost'`.

> **Note on BLE UUID variation:** ELM327 BLE clone adapters use vendor-specific UUIDs. The most common combination is service `0xFFF0`, write characteristic `0xFFF2`, notify characteristic `0xFFF1`. The app documents these as constants and allows them to be overridden via a `vite.config.ts` env variable for adapters with different UUIDs (e.g., `0x18F0` service used by some Veepeak adapters). Source: [shinylib.net OBD BLE](https://shinylib.net/obd/ble/).

---

### Module: `src/trip/`

**`tripCalculator.ts`** — Accumulates trip metrics from a stream of `Frame` objects.

```typescript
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
  fuelEstimateLper100km: number;
  peakRpm: number;
  averageLoadPercent: number;
}

export class TripCalculator {
  constructor();
  processFrame(frame: Frame): TripState;
  reset(): void;
  getState(): TripState;
}
```

Distance integration: `Δdistance = speedKmh × (Δt_ms / 3_600_000)`.

Fuel estimate:
1. `fuel_rate_lph = (load_pct / 100) × 8.0`
2. `Δfuel_litres = fuel_rate_lph × (Δt_ms / 3_600_000)`
3. `fuelEstimateLper100km = (accumulated_litres / distanceKm) × 100`; returns `0` while `distanceKm < 0.001` to avoid division by zero.

The first frame of a new trip sets the reference timestamp; no distance delta is accumulated for the first frame.

---

### Module: `src/ui/`

**`Dashboard.tsx`** — Root layout component. Reads `AppState` from the Zustand store and passes slices to child components. Renders:
- Six `BarGauge` components (speed, RPM, coolant, load, throttle, fuel).
- Five `ReadoutCell` components (trip distance, trip time, avg speed, current speed, fuel estimate).
- One `MessageLine` component (20+ character scrolling/static status).
- One `InsightsPanel` component.
- `ConnectButton` / `DisconnectButton` / `ResetTripButton`.

**`BarGauge.tsx`** — Renders a segmented bar gauge (N segments, filled count proportional to value/max) plus a numeric readout in LCD/VFD font.

**`ReadoutCell.tsx`** — Displays a labelled numeric value in LCD/VFD font.

**`MessageLine.tsx`** — Dot-matrix scrolling text ticker for status messages (≥20 characters).

**`InsightsPanel.tsx`** — Displays LLM tips or loading/error state. Dispatches the `getInsights` action.

**Font and colour strategy:**
- Font: `DS-Digital` or `Share Tech Mono` (Google Fonts) for the LCD/VFD aesthetic. Loaded via `@font-face` in global CSS.
- Primary digit colour: `#00FF41` (green) or `#FFA500` (amber). The user can toggle via a button stored in `AppState.theme`.
- Background: `#0a0a0a`. Gauge bezel: `#1a1a1a` with a subtle inset box-shadow.
- All layout in CSS Grid; the dashboard occupies full viewport width, constrained at ≥1280 px with no horizontal scroll.

---

### Module: `src/insights/`

**`assembler.ts`** — Builds a plain-English trip summary string from `TripState` for the LLM prompt.

**`llmClient.ts`** — Makes a `fetch` POST to the OpenAI Chat Completions endpoint (or compatible). API key read from `import.meta.env.VITE_LLM_API_KEY`. Returns `InsightResult`.

```typescript
export type InsightResult =
  | { ok: true;  tips: string[] }
  | { ok: false; error: string };
```

The prompt instructs the LLM to return exactly JSON: `{ "tips": ["...", "...", "..."] }` with at least two driving-style tips and one NVH tip. The client enforces a 15-second `AbortController` timeout.

---

### Store: `src/store/appStore.ts`

```typescript
export type AppMode = 'demo' | 'live';
export type Theme  = 'green' | 'amber';
export type InsightsStatus = 'idle' | 'loading' | 'done' | 'error';

export interface AppState {
  mode: AppMode;
  connectionState: ConnectionState;   // from obd/
  currentFrame: Frame | null;
  tripState: TripState;
  message: string;
  theme: Theme;
  insights: { status: InsightsStatus; tips: string[]; error: string };
}

export interface AppActions {
  setMode(mode: AppMode): void;
  setConnectionState(cs: ConnectionState): void;
  processFrame(frame: Frame): void;
  resetTrip(): void;
  setMessage(msg: string): void;
  setTheme(theme: Theme): void;
  fetchInsights(): Promise<void>;
}
```

`processFrame` calls `TripCalculator.processFrame` internally and writes the result into `tripState`. The `TripCalculator` instance is held outside the store (in the same module) to avoid serialising mutable class state into Zustand's snapshot.

---

### Demo Player: `src/demo/demoPlayer.ts`

```typescript
export class DemoPlayer {
  constructor(sampleDrive: Frame[], onFrame: (f: Frame) => void);
  start(): void;
  stop(): void;
  reset(): void;   // rewinds to index 0 and continues playing
}
```

Internally uses `setInterval` at 500 ms. On reaching the last frame, loops back to index 0. `reset()` resets the index but does not restart the interval.

---

## Data Models

### Sample Drive JSON format (`public/sample-drive.json`)

```jsonc
[
  {
    "timestamp": 1700000000000,
    "speedKmh": 42,
    "rpm": 2100,
    "coolantCelsius": 88,
    "loadPercent": 35.3,
    "throttlePercent": 28.2,
    "fuelPercent": 72.5
  },
  // ... ~1200 frames (10 min × 2 Hz)
]
```

All numeric fields are plain numbers matching the `Frame` interface exactly. The file is bundled into `public/` and fetched at app startup via `fetch('/sample-drive.json')`.

### ELM327 raw response format

A typical multi-byte PID response: `"41 0C 1A F8\r\n>"`.

- Byte 0: `41` (mode 0x01 response = 0x40 + 0x01)
- Byte 1: PID echo (e.g. `0C`)
- Bytes 2+: data bytes A, B, ...

The parser splits on whitespace, skips the first two tokens, then parses the remaining hex strings as `parseInt(token, 16)`.

### OpenAI request / response

Request body (POST `/v1/chat/completions`):
```json
{
  "model": "gpt-4o-mini",
  "response_format": { "type": "json_object" },
  "messages": [
    { "role": "system", "content": "You are a driving coach..." },
    { "role": "user",   "content": "<assembled trip summary>" }
  ]
}
```

Response: standard OpenAI Chat Completions JSON; the app reads `choices[0].message.content`, parses it as JSON, and extracts the `tips` array.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: PID Parser round-trip

*For any* valid numeric value within the defined range of a PID, encoding that value to an ELM327 hex response string and then parsing the resulting string with `parsePID` SHALL return a `ParseSuccess` whose `value` equals the original numeric value within the precision defined by the PID formula.

**Validates: Requirements 3.8**

### Property 2: PID Parser error handling

*For any* string that is malformed (empty, non-hex tokens, wrong byte count, or unrecognised PID code), `parsePID` SHALL return a `ParseError` (i.e. `{ ok: false }`) and SHALL NOT throw an exception.

**Validates: Requirements 3.7**

### Property 3: Trip distance accumulation under constant speed

*For any* sequence of N frames with constant speed S km/h and uniform time intervals T milliseconds, `TripCalculator` SHALL compute a trip distance equal to `S × ((N−1) × T / 3_600_000)` kilometres, within a relative tolerance of 0.1%.

**Validates: Requirements 4.1, 4.7**

### Property 4: Trip Calculator reset invariant

*For any* sequence of frames processed before a reset, calling `reset()` and then processing a new sequence of frames SHALL produce `TripState` values as if only the post-reset frames were ever processed.

**Validates: Requirements 4.6**

### Property 5: Average speed consistency

*For any* sequence of at least one frame, the `averageSpeedKmh` in the returned `TripState` SHALL equal `distanceKm / (elapsedSeconds / 3600)` within floating-point precision (relative error < 1e-9).

**Validates: Requirements 4.3**

### Property 6: Insights assembler field completeness

*For any* valid `TripState` object, the string produced by the insights assembler SHALL contain the average speed, average RPM, average engine load, peak RPM, and total distance values from that `TripState`.

**Validates: Requirements 6.1**

---

## Error Handling

| Scenario | Handling |
|---|---|
| `navigator.bluetooth` unavailable | `obdManager.connect()` resolves to an error; store sets `connectionState = 'disconnected'`; `MessageLine` shows "Live Mode requires Chrome + Bluetooth." |
| Bluetooth connection lost mid-session | `gattserverdisconnected` event sets `connectionState = 'lost'`; `MessageLine` shows "CONNECTION LOST"; app stays on live screen without crashing |
| Malformed PID response | `parsePID` returns `ParseError`; `OBDManager` skips the frame for that PID; the previous value remains in the gauge |
| `fetch('/sample-drive.json')` failure | App shows an error overlay and disables the demo player start |
| LLM API key missing | `InsightsPanel` renders "Add a VITE_LLM_API_KEY to enable insights" and does not call `llmClient` |
| LLM request timeout (>15 s) | `AbortController` triggers; `InsightsPanel` shows "Insights unavailable — try again"; button re-enabled |
| LLM non-JSON or malformed response | JSON parse catches; treated as an error response |
| Division by zero in fuel estimate | `distanceKm < 0.001` guard returns `0` |
| Division by zero in average speed | `elapsedSeconds === 0` guard returns `0` |

---

## Testing Strategy

### Unit tests (Vitest)

Located alongside source files as `*.test.ts`.

- **`obd/pidParser.test.ts`**: One valid-input test and one invalid-input test per PID (12 tests total). Tests cover out-of-range byte values, empty strings, truncated responses, and responses with extra whitespace.
- **`trip/tripCalculator.test.ts`**: Tests for first-frame baseline, monotone distance growth, reset-then-reaccumulate, and fuel-estimate formula.
- **`insights/assembler.test.ts`**: Tests that the assembled prompt string contains each required metric.
- **`ui/` component tests**: Smoke tests using `@testing-library/react` to confirm gauge renders without crashing and shows the expected value.

### Property-based tests (fast-check + Vitest)

Located in `*.property.test.ts` files.

Each test is configured with `{ numRuns: 100 }`.

**`obd/pidParser.property.test.ts`**

- Property 1 — Round-trip: for each PID, generate a random integer (or float) within the PID's valid raw-byte range (0–255 for single-byte PIDs, 0–65535 for RPM), call `encodePID`, then `parsePID`, assert `result.ok === true && result.value ≈ original`.
  - Tag: `Feature: retro-trip-computer, Property 1: PID Parser round-trip`
- Property 2 — Error on malformed input: generate arbitrary strings (fc.string()), call `parsePID` for each PID, assert that the result is never a thrown exception — either `ParseSuccess` or `ParseError` is returned.
  - Tag: `Feature: retro-trip-computer, Property 2: PID Parser error handling`

**`trip/tripCalculator.property.test.ts`**

- Property 3 — Distance accumulation: generate `N` (2–50), constant speed S (1–200 km/h), and interval T (100–2000 ms). Build a frame sequence and run through `TripCalculator`. Assert accumulated distance is within 0.1% of the analytical value.
  - Tag: `Feature: retro-trip-computer, Property 3: Trip distance accumulation under constant speed`
- Property 4 — Reset invariant: generate two independent frame sequences, process the first, call `reset()`, process the second, assert the final `TripState` matches running the second sequence alone from a fresh `TripCalculator`.
  - Tag: `Feature: retro-trip-computer, Property 4: Trip Calculator reset invariant`
- Property 5 — Average speed consistency: generate any valid frame sequence (at least 2 frames), assert `averageSpeedKmh ≈ distanceKm / (elapsedSeconds / 3600)`.
  - Tag: `Feature: retro-trip-computer, Property 5: Average speed consistency`

**`insights/assembler.property.test.ts`**

- Property 6 — Field completeness: generate random `TripState` objects with arbitrary (but valid) numeric values; call `assembler.assembleSummary(state)`, assert that the returned string contains string representations of all five required metrics.
  - Tag: `Feature: retro-trip-computer, Property 6: Insights assembler field completeness`

### Integration / smoke notes

- Demo playback end-to-end is verified by a Vitest test that runs `DemoPlayer` for a few ticks against a short in-memory frame array and confirms the store's `tripState.distanceKm` grows.
- Web Bluetooth and LLM calls are not property-tested; they are tested via manual verification in a real browser during the sprint.
