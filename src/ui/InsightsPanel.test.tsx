import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InsightsPanel } from './InsightsPanel';
import { resetAppStore } from '../store/appStore';

afterEach(() => {
  cleanup();
  act(() => {
    resetAppStore();
  });
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('InsightsPanel', () => {
  it('shows offline tips and no request button when the API key is absent', () => {
    render(<InsightsPanel apiKeyConfigured={false} />);
    expect(screen.getByTestId('offline-label')).toHaveTextContent('OFFLINE / LOCAL');
    expect(screen.getByTestId('offline-tips')).toHaveTextContent('COLLECTING TRIP DATA.');
    expect(screen.getByText('Add a VITE_LLM_API_KEY to enable insights')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /get insights/i })).not.toBeInTheDocument();
  });

  it('disables the button and shows a loading indicator while the request is in flight', async () => {
    vi.stubEnv('VITE_LLM_API_KEY', 'sk-test');
    let resolveFetch: (value: unknown) => void = () => undefined;
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => new Promise((resolve) => {
      resolveFetch = resolve;
    })));

    render(<InsightsPanel apiKeyConfigured />);
    const button = screen.getByRole('button', { name: /get insights/i });
    fireEvent.click(button);

    expect(button).toBeDisabled();
    expect(screen.getByTestId('insights-loading')).toBeInTheDocument();

    resolveFetch({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify({ tips: ['Coast in gear', 'Keep speed steady', 'Avoid low-rpm lugging'] }) } }],
      }),
    });

    expect(await screen.findByText('Coast in gear')).toBeInTheDocument();
    expect(screen.getByText('Avoid low-rpm lugging')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /get insights/i })).toBeEnabled();
  });

  it('shows the error and re-enables the button when the request fails', async () => {
    vi.stubEnv('VITE_LLM_API_KEY', 'sk-test');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Insights unavailable — try again')));

    render(<InsightsPanel apiKeyConfigured />);
    const button = screen.getByRole('button', { name: /get insights/i });
    fireEvent.click(button);

    expect(await screen.findByRole('alert')).toHaveTextContent('Insights unavailable — try again');
    expect(button).toBeEnabled();
  });
});
