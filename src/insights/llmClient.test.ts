import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchInsights } from './llmClient';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('fetchInsights', () => {
  it('returns an error and does not call the network when the API key is absent', async () => {
    vi.stubEnv('VITE_LLM_API_KEY', '');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchInsights('a short trip');

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/VITE_LLM_API_KEY/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('posts the summary and extracts the tips array', async () => {
    vi.stubEnv('VITE_LLM_API_KEY', 'sk-test');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify({
              tips: ['Ease off the throttle', 'Hold a steadier speed', 'Low-rpm drone under load'],
            }),
          },
        }],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchInsights('trip summary');

    expect(result).toEqual({
      ok: true,
      tips: ['Ease off the throttle', 'Hold a steadier speed', 'Low-rpm drone under load'],
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect(String(init.body)).toContain('trip summary');
  });

  it('treats a non-JSON completion as an error', async () => {
    vi.stubEnv('VITE_LLM_API_KEY', 'sk-test');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'sure, drive nicely' } }] }),
    }));

    const result = await fetchInsights('trip summary');
    expect(result.ok).toBe(false);
  });

  it('reports an HTTP failure without throwing', async () => {
    vi.stubEnv('VITE_LLM_API_KEY', 'sk-test');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
    }));

    const result = await fetchInsights('trip summary');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/401/);
  });

  it('returns a timeout error when the request exceeds 15 seconds', async () => {
    vi.useFakeTimers();
    vi.stubEnv('VITE_LLM_API_KEY', 'sk-test');
    vi.stubGlobal('fetch', vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        });
      });
    }));

    const pending = fetchInsights('trip summary');
    await vi.advanceTimersByTimeAsync(15_000);
    const result = await pending;

    expect(result).toEqual({ ok: false, error: 'Insights unavailable — try again' });
  });

  it('returns a network error message when fetch rejects', async () => {
    vi.stubEnv('VITE_LLM_API_KEY', 'sk-test');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));

    const result = await fetchInsights('trip summary');
    expect(result).toEqual({ ok: false, error: 'network down' });
  });
});
