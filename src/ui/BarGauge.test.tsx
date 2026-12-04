import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BarGauge } from './BarGauge';

describe('BarGauge', () => {
  it('renders the label, numeric value, and filled segments', () => {
    render(<BarGauge label="SPEED" value={127} max={255} unit="km/h" />);

    expect(screen.getByText('SPEED')).toBeInTheDocument();
    expect(screen.getByText('127')).toBeInTheDocument();
    expect(screen.getByText('km/h')).toBeInTheDocument();

    const segments = screen.getAllByTestId('gauge-segment');
    expect(segments).toHaveLength(20);
    const filled = segments.filter((segment) => segment.getAttribute('data-filled') === 'true');
    expect(filled).toHaveLength(Math.round((127 / 255) * 20));
  });

  it('uses the requested segment count', () => {
    render(<BarGauge label="LOAD" value={50} max={100} segments={10} unit="%" digits={1} />);
    expect(screen.getByText('50.0')).toBeInTheDocument();
    expect(screen.getAllByTestId('gauge-segment')).toHaveLength(10);
    const filled = screen.getAllByTestId('gauge-segment').filter((segment) => segment.dataset.filled === 'true');
    expect(filled).toHaveLength(5);
  });
});
