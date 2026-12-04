# Implementation Plan: Retro Trip Computer

## Overview

Build the app in discrete layers, each compilable and testable in isolation: project scaffolding → pure logic modules (`obd/`, `trip/`, `insights/`) → Zustand store + demo player → React UI shell → wiring and integration. TypeScript throughout; Vitest + fast-check for all tests.

## Tasks

- [x] 1. Scaffold the project and configure tooling
  - Run `npm create vite@latest . -- --template react-ts` in the workspace root (or equivalent), confirm React 18 + TypeScript 5 output
  - Add dependencies: `zustand`, `fast-check`; dev dependencies: `vitest`, `@vitest/coverage-v8`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`
  - Configure `vitest.config.ts` with `environment: 'jsdom'` and `globals: true`
  - Create the directory skeleton: `src/obd/`, `src/trip/`, `src/ui/`, `src/insights/`, `src/store/`, `src/demo/`
  - Add a `public/` placeholder `sample-drive.json` (empty array for now)
  - Set up `tsconfig.json` with strict mode enabled
  - _Requirements: 7.1, 7.2, 7.3, 7.4_

- [x] 2. Implement the PID Parser
  - [x] 2.1 Create `src/obd/pidParser.ts` with `PIDCode`, `ParseSuccess`, `ParseError`, `ParseResult` types
    - Implement `parsePID(pid, raw)` following the parsing rules: strip service/PID echo bytes, apply the per-PID formula, return `ParseSuccess` or `ParseError`
    - Implement `encodePID(pid, value)` for round-trip testing (encode a numeric value back to ELM327 hex string)
    - Apply range guards and return `ParseError` for malformed or unrecognised input without throwing
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8_

  - [x] 2.2 Write unit tests for `pidParser.ts`
    - Create `src/obd/pidParser.test.ts`
    - One valid-input test and one invalid-input test per PID (12 tests total)
    - Cover empty strings, non-hex tokens, wrong byte count, unrecognised PID codes
    - _Requirements: 7.5_

  - [x] 2.3 Write property test for PID Parser round-trip (Property 1)
    - Create `src/obd/pidParser.property.test.ts`
    - **Property 1: PID Parser round-trip** — for each PID, generate a random integer/float within the valid raw-byte range, call `encodePID`, then `parsePID`, assert `result.ok === true && result.value ≈ original`
    - Configure with `{ numRuns: 100 }`
    - **Validates: Requirements 3.8**

  - [x] 2.4 Write property test for PID Parser error handling (Property 2)
    - In `src/obd/pidParser.property.test.ts`
    - **Property 2: PID Parser error handling** — generate arbitrary strings via `fc.string()`, call `parsePID` for each PID, assert that the call never throws (result is always `ParseSuccess | ParseError`)
    - Configure with `{ numRuns: 100 }`
    - **Validates: Requirements 3.7**

- [x] 3. Implement the Trip Calculator
  - [x] 3.1 Create `src/trip/tripCalculator.ts` with `Frame` and `TripState` interfaces and `TripCalculator` class
    - Implement `processFrame(frame)`: on first frame set reference timestamp; on subsequent frames compute `Δt`, accumulate `Δdistance = speedKmh × (Δt / 3_600_000)`, update `elapsedSeconds`, `peakRpm`, running load sum for average
    - Implement fuel estimate formula: `fuel_rate_lph = (load_pct / 100) × 8.0`; accumulate `Δfuel`; return `(accumulated_litres / distanceKm) × 100` guarded by `distanceKm < 0.001` returning `0`
    - Implement average speed guard: return `0` when `elapsedSeconds === 0`
    - Implement `reset()`: clear all accumulators and reference timestamp
    - Implement `getState()`: return current `TripState` snapshot
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_

  - [x] 3.2 Write unit tests for `tripCalculator.ts`
    - Create `src/trip/tripCalculator.test.ts`
    - Test first-frame baseline (no distance on first frame), monotone distance growth, reset-then-reaccumulate, fuel-estimate formula correctness, average speed guard at zero elapsed time
    - _Requirements: 4.1, 4.3, 4.5, 4.6_

  - [x] 3.3 Write property test for trip distance accumulation (Property 3)
    - Create `src/trip/tripCalculator.property.test.ts`
    - **Property 3: Trip distance accumulation under constant speed** — generate `N` (2–50), constant speed S (1–200 km/h), uniform interval T (100–2000 ms); build frame sequence; assert accumulated distance is within 0.1% of `S × ((N−1) × T / 3_600_000)`
    - Configure with `{ numRuns: 100 }`
    - **Validates: Requirements 4.1, 4.7**

  - [x] 3.4 Write property test for Trip Calculator reset invariant (Property 4)
    - In `src/trip/tripCalculator.property.test.ts`
    - **Property 4: Trip Calculator reset invariant** — generate two independent frame sequences; process the first, call `reset()`, process the second; assert the final `TripState` matches running the second sequence alone on a fresh `TripCalculator`
    - Configure with `{ numRuns: 100 }`
    - **Validates: Requirements 4.6**

  - [x] 3.5 Write property test for average speed consistency (Property 5)
    - In `src/trip/tripCalculator.property.test.ts`
    - **Property 5: Average speed consistency** — generate any valid frame sequence (at least 2 frames); assert `averageSpeedKmh ≈ distanceKm / (elapsedSeconds / 3600)` with relative error < 1e-9
    - Configure with `{ numRuns: 100 }`
    - **Validates: Requirements 4.3**

- [x] 4. Checkpoint — Logic layer complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Implement the Insights assembler and LLM client
  - [x] 5.1 Create `src/insights/assembler.ts`
    - Implement `assembleSummary(state: TripState): string` that produces a plain-English trip summary containing average speed, average RPM (if tracked), average engine load, peak RPM, and total distance
    - _Requirements: 6.1_

  - [x] 5.2 Write unit tests for `assembler.ts`
    - Create `src/insights/assembler.test.ts`
    - Assert that the assembled string contains each required metric value
    - _Requirements: 7.5_

  - [x] 5.3 Write property test for insights assembler field completeness (Property 6)
    - Create `src/insights/assembler.property.test.ts`
    - **Property 6: Insights assembler field completeness** — generate random valid `TripState` objects with arbitrary numeric values; call `assembleSummary`; assert the returned string contains string representations of all five required metrics
    - Configure with `{ numRuns: 100 }`
    - **Validates: Requirements 6.1**

  - [x] 5.4 Create `src/insights/llmClient.ts`
    - Implement `fetchInsights(summary: string): Promise<InsightResult>` using `fetch` POST to the OpenAI Chat Completions endpoint
    - Read API key from `import.meta.env.VITE_LLM_API_KEY`; return `{ ok: false, error: '...' }` immediately when key is absent
    - Enforce a 15-second `AbortController` timeout; catch timeout and network errors as `{ ok: false, error }`
    - Parse `choices[0].message.content` as JSON, extract `tips` array; handle malformed JSON as an error
    - _Requirements: 6.2, 6.3, 6.4, 6.5_

- [x] 6. Implement the Zustand store and Demo Player
  - [x] 6.1 Create `src/store/appStore.ts`
    - Define `AppMode`, `Theme`, `InsightsStatus` types and `AppState` + `AppActions` interfaces
    - Instantiate a `TripCalculator` outside the store (module-level); use it in `processFrame` action
    - Implement all actions: `setMode`, `setConnectionState`, `processFrame`, `resetTrip`, `setMessage`, `setTheme`, `fetchInsights`
    - `fetchInsights` calls `assembleSummary` then `llmClient.fetchInsights` and updates `insights` slice
    - _Requirements: 1.3, 1.6, 2.6, 4.6, 6.1, 6.3, 6.4_

  - [x] 6.2 Create the sample drive JSON and `src/demo/demoPlayer.ts`
    - Generate `public/sample-drive.json` with ~1200 frames (10 min × 2 Hz) using realistic but synthetic data covering all six PID fields
    - Implement `DemoPlayer` class with `start()`, `stop()`, `reset()` using `setInterval` at 500 ms; loop on last frame; on each tick call `onFrame` callback
    - _Requirements: 1.1, 1.2, 1.4, 1.5_

- [x] 7. Implement the OBD Manager
  - Create `src/obd/obdManager.ts` implementing the `OBDManager` interface
  - On `connect()`: call `navigator.bluetooth.requestDevice` with the `0xFFF0` service filter; get GATT server, primary service, write (`0xFFF2`) and notify (`0xFFF1`) characteristics; handle `navigator.bluetooth` being undefined by returning an error message
  - Send init commands (`ATZ`, `ATE0`, `ATL0`, `ATSP0`) over the write characteristic, waiting for `"OK"` / `"ELM327"` in the notify buffer
  - Poll PIDs in sequence; assemble a `Frame` from each complete cycle and invoke registered callbacks
  - On `gattserverdisconnected`, set `connectionState = 'lost'`
  - Export BLE UUID constants with env-override comments for adapter variants
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_

- [x] 8. Build the React UI shell
  - [x] 8.1 Set up global styles in `src/index.css`
    - Dark background `#0a0a0a`; import LCD/VFD font (`DS-Digital` or `Share Tech Mono`) via `@font-face` or Google Fonts link
    - Define CSS custom properties for green (`#00FF41`) and amber (`#FFA500`) themes
    - Set up full-viewport CSS Grid layout base
    - _Requirements: 5.1, 5.2_

  - [x] 8.2 Create `src/ui/BarGauge.tsx`
    - Props: `label`, `value`, `max`, `segments` (default 20), `unit`
    - Render N segment divs; fill count = `Math.round((value / max) * segments)`; apply theme colour via CSS custom property
    - Render numeric readout in LCD/VFD font below the gauge
    - _Requirements: 5.3_

  - [x] 8.3 Create `src/ui/ReadoutCell.tsx`
    - Props: `label`, `value`, `unit`
    - Render labelled numeric value in LCD/VFD font
    - _Requirements: 5.5_

  - [x] 8.4 Create `src/ui/MessageLine.tsx`
    - Props: `message`
    - Render a fixed-width element (at least 20 character columns) in a dot-matrix style font
    - Implement CSS marquee scroll when message length > 20 characters, static display otherwise
    - _Requirements: 5.4_

  - [x] 8.5 Create `src/ui/InsightsPanel.tsx`
    - Subscribe to `insights` slice from the Zustand store
    - Show "Add a VITE_LLM_API_KEY to enable insights" when key absent (passed as prop or env-checked)
    - Show loading indicator and disabled button during `status === 'loading'`
    - Show tips list during `status === 'done'`
    - Show error message and re-enabled button during `status === 'error'`
    - Dispatch `fetchInsights()` action on button click
    - _Requirements: 6.2, 6.3, 6.4, 6.5_

  - [x] 8.6 Create `src/ui/Dashboard.tsx`
    - Subscribe to full `AppState` from Zustand store
    - Render six `BarGauge` components (speed 0–255, RPM 0–8000, coolant −40–215, load 0–100, throttle 0–100, fuel 0–100)
    - Render five `ReadoutCell` components (distance, elapsed time formatted as hh:mm:ss, avg speed, current speed, fuel estimate)
    - Render `MessageLine`, `InsightsPanel`, `ConnectButton`, `DisconnectButton`, `ResetTripButton`, and a theme toggle button
    - Wire `ConnectButton` to `obdManager.connect()` + `setMode('live')` + `setConnectionState`; wire `DisconnectButton` to `obdManager.disconnect()` + `setMode('demo')`
    - Wire `ResetTripButton` to `resetTrip()` store action and show confirmation in `MessageLine`
    - On mount in demo mode, fetch `/sample-drive.json`, instantiate `DemoPlayer`, call `start()`; show fetch error overlay on failure
    - Apply `data-theme` attribute to root element based on `AppState.theme` for CSS variable switching
    - _Requirements: 1.1, 1.3, 1.6, 2.1, 2.5, 2.6, 5.3, 5.5, 5.6_

  - [x] 8.7 Write smoke tests for UI components
    - Create `src/ui/Dashboard.test.tsx`, `BarGauge.test.tsx`, `ReadoutCell.test.tsx`, `MessageLine.test.tsx`
    - Use `@testing-library/react` to confirm each component renders without crashing and shows the expected value or label
    - Mock the Zustand store and OBD manager where needed
    - _Requirements: 7.3_

- [x] 9. Checkpoint — UI components complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Wire everything together and integrate
  - [x] 10.1 Update `src/main.tsx` and `src/App.tsx`
    - Mount `Dashboard` as the root component
    - Confirm demo playback starts automatically on first render (no user action required)
    - _Requirements: 1.1, 1.2_

  - [x] 10.2 Write a Vitest integration test for demo playback
    - Create `src/demo/demoPlayer.test.ts`
    - Run `DemoPlayer` for a few ticks against a short in-memory frame array
    - Assert that the store's `tripState.distanceKm` grows after several frames and that playback loops correctly
    - _Requirements: 1.2, 1.4, 4.1_

  - [x] 10.3 Verify 1280×720 layout constraint
    - Add a Vitest + jsdom test or manual smoke check that the `Dashboard` renders all six gauges and five readouts in the DOM without overflow at a 1280 px container width
    - _Requirements: 5.6_

- [x] 11. Final checkpoint — Full suite green
  - Ensure all tests pass, ask the user if questions arise.

- [x] 12. Phone layout and offline insights
  - [x] 12.1 Keep trip readouts fully visible around 360–430 px
    - Stack the trip and insights panels to one column, drop value ellipsis, and show the status line in full instead of a clipped marquee
    - Leave the 1280×720 grid unchanged
  - [x] 12.2 Add a deterministic offline insights engine
    - Rule tips for high-RPM share, lugging, harsh throttle, idle time, coolant warm-up, and cruise efficiency, labelled OFFLINE / LOCAL
    - Call the LLM only when `VITE_LLM_API_KEY` is set. Without a key, show the offline tips and do not fetch or ask for a key
    - Unit tests plus a fast-check property test for tip shape and the share rules

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Property tests are co-located in `*.property.test.ts` files alongside their unit test counterparts
- The `encodePID` function in `pidParser.ts` is only for round-trip testing and is not called in the production flow
- BLE UUID constants in `obdManager.ts` can be overridden via `vite.config.ts` env variables for adapter variants (e.g. `0x18F0` service)
- The LLM API key is read from `VITE_LLM_API_KEY`. Without it the insights panel shows offline rule tips and does not call the network

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "2.4", "3.1"] },
    { "id": 3, "tasks": ["3.2", "3.3", "3.4", "3.5"] },
    { "id": 4, "tasks": ["4"] },
    { "id": 5, "tasks": ["5.1", "5.4"] },
    { "id": 6, "tasks": ["5.2", "5.3", "6.1", "6.2"] },
    { "id": 7, "tasks": ["7"] },
    { "id": 8, "tasks": ["8.1", "8.2", "8.3", "8.4"] },
    { "id": 9, "tasks": ["8.5", "8.6"] },
    { "id": 10, "tasks": ["8.7"] },
    { "id": 11, "tasks": ["9"] },
    { "id": 12, "tasks": ["10.1"] },
    { "id": 13, "tasks": ["10.2", "10.3"] },
    { "id": 14, "tasks": ["11"] }
  ]
}
```
