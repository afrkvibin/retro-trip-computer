export type InsightResult =
  | { ok: true; tips: string[] }
  | { ok: false; error: string };

const ENDPOINT = 'https://api.openai.com/v1/chat/completions';
const MODEL = 'gpt-4o-mini';
const TIMEOUT_MS = 15_000;

const SYSTEM_PROMPT =
  'You are a driving coach. Analyze the trip data and return exactly JSON in format: {"tips": ["...", "...", "..."]}. Include at least 2 driving-style tips and 1 NVH tip about engine sound/vibration patterns.';

export async function fetchInsights(summary: string): Promise<InsightResult> {
  const apiKey = import.meta.env.VITE_LLM_API_KEY;

  if (!apiKey) {
    return {
      ok: false,
      error: 'No API key configured. Add VITE_LLM_API_KEY to enable insights.',
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: MODEL,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: summary },
        ],
      }),
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      return {
        ok: false,
        error: `API request failed: ${response.status} ${response.statusText}`,
      };
    }

    const data = await response.json();
    const content: string = data?.choices?.[0]?.message?.content;

    if (typeof content !== 'string') {
      return { ok: false, error: 'Unexpected response format from API.' };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      return { ok: false, error: 'Could not parse JSON response from API.' };
    }

    const tips = (parsed as Record<string, unknown>)?.tips;
    if (!Array.isArray(tips)) {
      return { ok: false, error: 'Response did not contain a tips array.' };
    }

    return { ok: true, tips: tips as string[] };
  } catch (err) {
    clearTimeout(timeoutId);

    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, error: 'Insights request timed out. Please try again.' };
    }

    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error. Please try again.',
    };
  }
}
