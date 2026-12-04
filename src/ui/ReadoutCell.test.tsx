import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ReadoutCell } from './ReadoutCell';

describe('ReadoutCell', () => {
  it('shows the label, value, and unit', () => {
    render(<ReadoutCell label="DIST" value="012.4" unit="km" />);
    expect(screen.getByText('DIST')).toBeInTheDocument();
    expect(screen.getByText('012.4')).toBeInTheDocument();
    expect(screen.getByText('km')).toBeInTheDocument();
  });
});
