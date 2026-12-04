import { useAppStore } from '../store/appStore';
import { hasLlmApiKey } from '../insights/llmClient';

interface InsightsPanelProps {
  apiKeyConfigured?: boolean;
}

export function InsightsPanel({ apiKeyConfigured = hasLlmApiKey() }: InsightsPanelProps) {
  const insights = useAppStore((state) => state.insights);
  const fetchInsights = useAppStore((state) => state.fetchInsights);
  const loading = insights.status === 'loading';

  return (
    <section className="panel insights" data-testid="insights-panel" aria-label="Driving insights">
      <h2 className="panel__title">INSIGHTS</h2>
      {!apiKeyConfigured ? (
        <p className="insights__placeholder">Add a VITE_LLM_API_KEY to enable insights</p>
      ) : (
        <>
          <button
            type="button"
            className="key"
            disabled={loading}
            onClick={() => {
              void fetchInsights();
            }}
          >
            Get Insights
          </button>
          {loading && (
            <p className="insights__status" data-testid="insights-loading">WORKING...</p>
          )}
          {insights.status === 'done' && (
            <ol className="insights__tips">
              {insights.tips.map((tip, index) => (
                <li key={`${tip}-${index}`}>{tip}</li>
              ))}
            </ol>
          )}
          {insights.status === 'error' && (
            <p className="insights__error" role="alert">{insights.error}</p>
          )}
          {insights.status === 'idle' && (
            <p className="insights__placeholder">Driving style and engine NVH notes.</p>
          )}
        </>
      )}
    </section>
  );
}
