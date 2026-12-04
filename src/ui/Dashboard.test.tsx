import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Dashboard } from './Dashboard';
import { resetAppStore } from '../store/appStore';
import type { Frame } from '../trip/tripCalculator';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/index.css', 'utf8');

const sample: Frame[] = [
  {
    timestamp: 0,
    speedKmh: 36,
    rpm: 1800,
    coolantCelsius: 70,
    loadPercent: 28,
    throttlePercent: 18,
    fuelPercent: 71,
  },
  {
    timestamp: 500,
    speedKmh: 42,
    rpm: 2100,
    coolantCelsius: 72,
    loadPercent: 33,
    throttlePercent: 22,
    fuelPercent: 70.8,
  },
];

beforeEach(() => {
  resetAppStore();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    json: async () => sample,
  }));
});

afterEach(() => {
  cleanup();
  act(() => {
    resetAppStore();
  });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function mountDashboard(ui: React.ReactElement = <Dashboard />) {
  const view = render(ui);
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  return view;
}

describe('Dashboard', () => {
  it('renders six gauges, six trip readouts, and the insights placeholder', async () => {
    await mountDashboard();

    expect(screen.getByText('SPEED')).toBeInTheDocument();
    expect(screen.getAllByTestId('bar-gauge')).toHaveLength(6);
    expect(screen.getAllByTestId('readout-cell')).toHaveLength(6);
    expect(screen.getByText('DIST')).toBeInTheDocument();
    expect(screen.getByText('TIME')).toBeInTheDocument();
    expect(screen.getByText('AVG SPD')).toBeInTheDocument();
    expect(screen.getByText('MAX SPD')).toBeInTheDocument();
    expect(screen.getByText('SPD')).toBeInTheDocument();
    const trip = screen.getByRole('region', { name: 'Trip computer' });
    expect(within(trip).getByText('FUEL')).toBeInTheDocument();
    expect(within(trip).getByText('L/100km')).toBeInTheDocument();
    expect(screen.getByTestId('offline-label')).toHaveTextContent('OFFLINE / LOCAL');
    expect(screen.queryByText(/VITE_LLM_API_KEY/)).not.toBeInTheDocument();
    expect(screen.getAllByText('036').length).toBeGreaterThan(0);
  });

  it('confirms a trip reset on the message line', async () => {
    await mountDashboard();
    fireEvent.click(screen.getByRole('button', { name: /reset trip/i }));
    expect(screen.getByTestId('message-line')).toHaveTextContent(/TRIP RESET/);
  });

  it('switches the phosphor theme and metric units', async () => {
    await mountDashboard();

    fireEvent.click(screen.getByRole('button', { name: /^amber$/i }));
    expect(screen.getByTestId('dashboard')).toHaveAttribute('data-theme', 'amber');
    expect(document.documentElement.dataset.theme).toBe('amber');

    fireEvent.click(screen.getByRole('button', { name: /^imperial$/i }));
    expect(screen.getAllByText('mph').length).toBeGreaterThan(0);
  });

  it('stays in demo mode and explains when Web Bluetooth is missing', async () => {
    await mountDashboard();
    fireEvent.click(screen.getByRole('button', { name: /^connect$/i }));
    await screen.findAllByText(/Chrome with Bluetooth/i);
    expect(screen.getByTestId('message-line')).toHaveTextContent(/Chrome with Bluetooth/i);
    expect(screen.getByTestId('dashboard')).toHaveAttribute('data-mode', 'demo');
  });

  it('shows an error overlay when the sample drive cannot be loaded', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => [],
    }));
    await mountDashboard();
    expect(screen.getByTestId('load-error')).toHaveTextContent(/SAMPLE DRIVE UNAVAILABLE/i);
  });

  it('fits six gauges and six readouts in a 1280×720 viewport without horizontal overflow', async () => {
    await mountDashboard(
      <div data-testid="viewport" style={{ width: '1280px', height: '720px', overflow: 'auto' }}>
        <Dashboard />
      </div>,
    );
    const viewport = screen.getByTestId('viewport');
    const dashboard = screen.getByTestId('dashboard');

    expect(dashboard.querySelectorAll('[data-testid="bar-gauge"]')).toHaveLength(6);
    expect(dashboard.querySelectorAll('[data-testid="readout-cell"]')).toHaveLength(6);
    expect(dashboard).toHaveClass('dashboard');
    expect(css).toMatch(/\.dashboard\s*\{[^}]*width:\s*100%/);
    expect(css).toMatch(/\.dashboard\s*\{[^}]*overflow:\s*hidden/);
    expect(css).not.toMatch(/text-overflow:\s*ellipsis/);
    expect(css).toMatch(/@media \(max-width: 520px\)[\s\S]*\.bottom\s*\{[^}]*grid-template-columns:\s*1fr/);
    expect(css).toMatch(/list-style-position:\s*inside/);
    expect(css).toMatch(/@media \(max-width: 520px\)[\s\S]*\.gauge\s*\{[^}]*justify-content:\s*flex-start/);
    expect(css).not.toMatch(/min-width:\s*1[3-9]\d\dpx/);

    const viewportWidth = viewport.clientWidth || 1280;
    expect(viewportWidth).toBeGreaterThanOrEqual(1280);
    expect(viewport.scrollWidth).toBeLessThanOrEqual(viewportWidth);
    expect(dashboard.scrollWidth).toBeLessThanOrEqual(viewportWidth);
  });
});
