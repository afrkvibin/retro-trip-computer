interface ReadoutCellProps {
  label: string;
  value: string;
  unit?: string;
}

export function ReadoutCell({ label, value, unit }: ReadoutCellProps) {
  return (
    <div className="readout" data-testid="readout-cell">
      <span className="readout__label">{label}</span>
      <span className="readout__value">{value}</span>
      {unit ? <span className="readout__unit">{unit}</span> : <span className="readout__unit" />}
    </div>
  );
}
