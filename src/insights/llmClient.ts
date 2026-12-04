export type InsightResult =
  | { ok: true; tips: string[] }
  | { ok: false; error: string };

const ENDPOINT = 'https://api.openai.com/v1/chat/completions';
const MODEL = 'gpt-4o-mini';
const TIMEOUT_MS = 15_000;

const SYSTEM_PROMPT =
  'You are a driving coach. Given a trip summary, return exactly JSON of the form {"tips": ["...", "...", "..."]}. ' +
  'Include at least two plain-language tips about driving style (acceleration smoothness, speed consistency) ' +
  'and at least one tip about engine sound or NVH patterns (lugging at low RPM, high-RPM drone).';

export function hasLlmApiKey(): boolean {
  return Boolean(import.meta.env.VITE_LLM_API_KEY);
}

/**
 * POST a trip summary to the OpenAI Chat Completions API.
 * Returns immediately when VITE_LLM_API_KEY is unset. Network failures,
 * non-JSON bodies, and the 15s abort are all returned as { ok: false }.
 */
export async function fetchInsights(summary: string): Promise<InsightResult> {
  const apiKey = import.meta.env.VITE_LLM_API_KEY;

  if (!apiKey) {
    return {
      ok: false,
      error: 'Add a VITE_LLM_API_KEY to enable insights',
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

    if (!response.ok) {
      return {
        ok: false,
        error: `API request failed: ${response.status} ${response.statusText}`,
      };
    }

    const data: unknown = await response.json();
    const content = readContent(data);
    if (content === null) {
      return { ok: false, error: 'Unexpected response format from API.' };
    }

    return parseTips(content);
  } catch (err) {
    if (isAbortError(err)) {
      return { ok: false, error: 'Insights unavailable — try again' };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error. Please try again.',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

function readContent(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const choices = (data as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const message = (choices[0] as { message?: { content?: unknown } }).message;
  return typeof message?.content === 'string' ? message.content : null;
}

function parseTips(content: string): InsightResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return { ok: false, error: 'Could not parse JSON response from API.' };
  }

  const tips = (parsed as { tips?: unknown } | null)?.tips;
  if (!Array.isArray(tips)) {
    return { ok: false, error: 'Response did not contain a tips array.' };
  }

  const clean = tips.filter((tip): tip is string => typeof tip === 'string' && tip.trim().length > 0);
  if (clean.length === 0) {
    return { ok: false, error: 'Response did not contain a tips array.' };
  }

  return { ok: true, tips: clean };
}

function isAbortError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'name' in err && err.name === 'AbortError';
}
