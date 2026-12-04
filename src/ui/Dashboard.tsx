import { useEffect, useState } from 'react';
import { useAppStore } from '../store/appStore';
import { DemoPlayer, sampleDriveUrl } from '../demo/demoPlayer';
import { obdManager } from '../obd/obdManager';
import type { Frame } from '../trip/tripCalculator';
import { BarGauge } from './BarGauge';
import { ReadoutCell } from './ReadoutCell';
import { MessageLine } from './MessageLine';
import { InsightsPanel } from './InsightsPanel';
import {
  displayDistance,
  displayFuel,
  displaySpeed,
  displayTemp,
  formatElapsed,
  formatSpeed,
  speedUnit,
  tempUnit,
} from './format';

export function Dashboard() {
  const mode = useAppStore((state) => state.mode);
  const connectionState = useAppStore((state) => state.connectionState);
  const frame = useAppStore((state) => state.currentFrame);
  const trip = useAppStore((state) => state.tripState);
  const message = useAppStore((state) => state.message);
  const theme = useAppStore((state) => state.theme);
  const units = useAppStore((state) => state.units);
  const setMode = useAppStore((state) => state.setMode);
  const setConnectionState = useAppStore((state) => state.setConnectionState);
  const setMessage = useAppStore((state) => state.setMessage);
  const setTheme = useAppStore((state) => state.setTheme);
  const setUnits = useAppStore((state) => state.setUnits);
  const resetTrip = useAppStore((state) => state.resetTrip);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const unsubscribeFrame = obdManager.onFrame((next) => {
      useAppStore.getState().processFrame(next);
    });
    const unsubscribeState = obdManager.onConnectionState((next) => {
      const store = useAppStore.getState();
      store.setConnectionState(next);
      if (next === 'lost') store.setMessage('CONNECTION LOST');
    });
    return () => {
      unsubscribeFrame();
      unsubscribeState();
    };
  }, []);

  useEffect(() => {
    if (mode !== 'demo') return;
    let cancelled = false;
    let player: DemoPlayer | null = null;

    (async () => {
      try {
        const response = await fetch(sampleDriveUrl());
        if (!response.ok) {
          throw new Error(`Sample drive request failed (${response.status})`);
        }
        const data = (await response.json()) as Frame[];
        if (!Array.isArray(data) || data.length === 0) {
          throw new Error('Sample drive file was empty.');
        }
        if (cancelled) return;
        setLoadError(null);
        player = new DemoPlayer(data, (next) => {
          useAppStore.getState().processFrame(next);
        });
        player.start();
      } catch (error) {
        if (cancelled) return;
        const text = error instanceof Error ? error.message : 'Could not load the sample drive.';
        setLoadError(text);
        useAppStore.getState().setMessage('SAMPLE DRIVE UNAVAILABLE');
      }
    })();

    return () => {
      cancelled = true;
      player?.stop();
    };
  }, [mode]);

  async function handleConnect() {
    setConnecting(true);
    setMessage('CONNECTING...');
    setConnectionState('connecting');
    const result = await obdManager.connect();
    setConnecting(false);
    if (!result.ok) {
      setConnectionState('disconnected');
      setMode('demo');
      setMessage(result.error);
      return;
    }
    setMode('live');
    setConnectionState('connected');
    setMessage('LIVE MODE - OBD-II LINK');
  }

  async function handleDisconnect() {
    await obdManager.disconnect();
    setConnectionState('disconnected');
    setMode('demo');
    setMessage('DEMO MODE - SAMPLE DRIVE PLAYING');
  }

  const speed = frame?.speedKmh ?? 0;
  const rpm = frame?.rpm ?? 0;
  const coolant = frame?.coolantCelsius ?? 0;
  const load = frame?.loadPercent ?? 0;
  const throttle = frame?.throttlePercent ?? 0;
  const fuelLevel = frame?.fuelPercent ?? 0;
  const distance = displayDistance(trip.distanceKm, units);
  const fuel = displayFuel(trip.fuelEstimateLper100km, units);
  const unitSpeed = speedUnit(units);

  const ledClass =
    connectionState === 'lost'
      ? 'led is-lost'
      : connectionState === 'connected'
        ? 'led is-live'
        : connectionState === 'connecting'
          ? 'led is-wait'
          : 'led is-demo';

  return (
    <div className="dashboard" data-theme={theme} data-mode={mode} data-testid="dashboard">
      <header className="dash-header">
        <div className="brand">
          <span className="brand__mark" aria-hidden="true">RTC</span>
          <div>
            <h1 className="brand__title">RETRO TRIP COMPUTER</h1>
            <p className="brand__sub">1990s LCD · OBD-II</p>
          </div>
        </div>
        <div className="status-cluster">
          <span className={ledClass} data-testid="status-led" />
          <span className="mode-chip">{mode === 'live' ? 'LIVE' : 'DEMO'}</span>
          <span className="mode-chip">
            {connectionState === 'lost' ? 'NO LINK' : connectionState === 'connected' ? 'LINK' : 'READY'}
          </span>
        </div>
        <div className="toggles" role="group" aria-label="Display options">
          <button
            type="button"
            className={theme === 'green' ? 'key is-active' : 'key'}
            onClick={() => setTheme('green')}
          >
            Green
          </button>
          <button
            type="button"
            className={theme === 'amber' ? 'key is-active' : 'key'}
            onClick={() => setTheme('amber')}
          >
            Amber
          </button>
          <button
            type="button"
            className={units === 'metric' ? 'key is-active' : 'key'}
            onClick={() => setUnits('metric')}
          >
            Metric
          </button>
          <button
            type="button"
            className={units === 'imperial' ? 'key is-active' : 'key'}
            onClick={() => setUnits('imperial')}
          >
            Imperial
          </button>
        </div>
      </header>

      <MessageLine message={message} />

      <section className="gauges" aria-label="Vehicle gauges">
        <BarGauge
          label="SPEED"
          value={speed}
          max={255}
          unit={unitSpeed}
          pad={3}
          displayValue={displaySpeed(speed, units)}
        />
        <BarGauge label="RPM" value={rpm} max={8000} unit="rpm" pad={4} />
        <BarGauge
          label="COOLANT"
          value={coolant}
          max={215}
          unit={tempUnit(units)}
          displayValue={displayTemp(coolant, units)}
        />
        <BarGauge label="LOAD" value={load} max={100} unit="%" digits={1} />
        <BarGauge label="THROTTLE" value={throttle} max={100} unit="%" digits={1} />
        <BarGauge label="FUEL" value={fuelLevel} max={100} unit="%" digits={1} />
      </section>

      <section className="bottom">
        <section className="panel trip-panel" aria-label="Trip computer">
          <h2 className="panel__title">TRIP</h2>
          <div className="readouts">
            <ReadoutCell label="DIST" value={distance.value} unit={distance.unit} />
            <ReadoutCell label="TIME" value={formatElapsed(trip.elapsedSeconds)} />
            <ReadoutCell label="AVG SPD" value={formatSpeed(trip.averageSpeedKmh, units)} unit={unitSpeed} />
            <ReadoutCell label="MAX SPD" value={formatSpeed(trip.maxSpeedKmh, units)} unit={unitSpeed} />
            <ReadoutCell label="SPD" value={formatSpeed(trip.currentSpeedKmh, units)} unit={unitSpeed} />
            <ReadoutCell label="FUEL" value={fuel.value} unit={fuel.unit} />
          </div>
        </section>
        <InsightsPanel />
      </section>

      <footer className="controls">
        <button
          type="button"
          className="key"
          onClick={() => {
            void handleConnect();
          }}
          disabled={connecting || connectionState === 'connected'}
        >
          Connect
        </button>
        <button
          type="button"
          className="key"
          onClick={() => {
            void handleDisconnect();
          }}
          disabled={mode !== 'live' && connectionState !== 'lost'}
        >
          Disconnect
        </button>
        <button type="button" className="key key--alert" onClick={() => resetTrip()}>
          Reset Trip
        </button>
        <span className="controls__hint">ELM327 BLE · 2 HZ DEMO</span>
      </footer>

      {loadError && (
        <div className="overlay" role="alert" data-testid="load-error">
          <div>
            <p className="overlay__title">SAMPLE DRIVE UNAVAILABLE</p>
            <p>{loadError}</p>
          </div>
        </div>
      )}
    </div>
  );
}
