# Retro Trip Computer

A 1990s-inspired car trip computer for the Kiroween 2026 hackathon (Resurrection category). Green or amber LCD gauges, a bundled sample drive, and optional live OBD-II.

**Live demo:** https://afrkvibin.github.io/retro-trip-computer/

## Features

- Retro LCD dashboard: segmented bar gauges, a dot-matrix message line, and green or amber phosphor
- Demo mode plays a 10-minute sample drive at 2 Hz — no car, no adapter, and no API key
- Live mode connects to an ELM327 Bluetooth adapter in Chrome (Web Bluetooth)
- Trip computer: distance, elapsed time, average speed, max speed, current speed, and a fuel-use estimate
- Metric units by default, with an imperial toggle (mph, miles, °F, mpg)
- Driving-style and engine-sound (NVH) tips from a local rule engine (idle, high RPM, harsh throttle, warm-up, cruise), labelled offline. The public demo does not ask for an API key. Set `VITE_LLM_API_KEY` only if you also want the LLM coach; without it the app never calls the network

## How to run

```bash
npm install
npm run dev
```

Vite serves the app under `/retro-trip-computer/` (the same base path as GitHub Pages). Open the URL printed in the terminal. Demo playback starts on its own.

```bash
npm test
npm run build
npm run preview
```

Optional insights: create a gitignored `.env.local` with your own key. Never commit it.

```bash
VITE_LLM_API_KEY=your-key-here
```

Live OBD-II needs desktop Chrome with Web Bluetooth, an ELM327 BLE adapter, and a vehicle. The device picker looks for the common `0xFFF0` UART service (`0xFFF2` write, `0xFFF1` notify). Other clones can override those UUIDs with `VITE_OBD_SERVICE_UUID`, `VITE_OBD_NOTIFY_UUID`, and `VITE_OBD_WRITE_UUID`. If Bluetooth is unavailable the app stays in demo mode and says so on the message line.

GitHub Pages deploys from `.github/workflows/deploy.yml` on every push to `main`. In the repository settings, set Pages to **GitHub Actions** so that workflow can publish the site.

## How Kiro was used

This project was spec-driven with Kiro.

- **Specs** in `.kiro/specs/retro-trip-computer/` — `requirements.md` (demo playback, live OBD-II, PID parsing, trip math, the retro dashboard, and the insights panel), `design.md` (module boundaries, the Zustand store, and the correctness properties), and `tasks.md` (the implementation plan).
- **Steering** in `.kiro/steering/` — `product.md` (a 1990s trip computer, short dashboard copy, metric by default with an imperial toggle) and `tech.md` (React, Vite, TypeScript, Vitest, fast-check, and no committed API keys).
- **Agent hooks** in `.kiro/hooks/`:
  - `run-obd-trip-tests.json` runs the related Vitest tests after an OBD or trip file is saved, and fixes failures.
  - `sync-readme-on-src-changes.json` updates the Features and How to run sections when user-facing source changes.
  - `verify-build-after-each-task.json` runs `npm test` and `npm run build` after each spec task.
