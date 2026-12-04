interface BarGaugeProps {
  label: string;
  value: number;
  max: number;
  segments?: number;
  unit: string;
  digits?: number;
  pad?: number;
  /** Shown in the numeric readout. The bar still tracks `value` against `max`. */
  displayValue?: number;
}

export function BarGauge({
  label,
  value,
  max,
  segments = 20,
  unit,
  digits = 0,
  pad = 0,
  displayValue,
}: BarGaugeProps) {
  const safeMax = max === 0 ? 1 : max;
  const ratio = Number.isFinite(value) ? value / safeMax : 0;
  const filled = Math.max(0, Math.min(segments, Math.round(ratio * segments)));
  const shown = displayValue ?? value;

  return (
    <div className="gauge" data-testid="bar-gauge">
      <div className="gauge__label">{label}</div>
      <div
        className="gauge__bar"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={Number.isFinite(value) ? Math.round(value) : 0}
      >
        {Array.from({ length: segments }, (_, index) => {
          const on = index < filled;
          return (
            <span
              key={index}
              data-testid="gauge-segment"
              data-filled={on ? 'true' : 'false'}
              className={on ? 'gauge__seg is-on' : 'gauge__seg'}
            />
          );
        })}
      </div>
      <div className="gauge__readout">
        <span className="gauge__digits">{formatGaugeNumber(shown, digits, pad)}</span>
        <span className="gauge__unit">{unit}</span>
      </div>
    </div>
  );
}

function formatGaugeNumber(value: number, digits: number, pad: number): string {
  if (!Number.isFinite(value)) return '----';
  const negative = value < 0;
  const body = Math.abs(value).toFixed(digits);
  const padded = pad > body.length ? body.padStart(pad, '0') : body;
  return negative ? `-${padded}` : padded;
}
