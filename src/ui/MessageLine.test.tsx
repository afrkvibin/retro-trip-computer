import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { MessageLine } from './MessageLine';

const css = readFileSync('src/index.css', 'utf8');

describe('MessageLine', () => {
  it('keeps a short message static inside a line at least 20 characters wide', () => {
    render(<MessageLine message="DEMO MODE" />);
    const text = screen.getByTestId('message-text');
    expect(text).toHaveTextContent('DEMO MODE');
    expect(text).not.toHaveClass('is-scrolling');
    expect(screen.getByTestId('message-line')).toHaveClass('message-line');
    expect(css).toMatch(/\.message-line\s*\{[^}]*min-width:\s*20ch/);
  });

  it('scrolls when the message is longer than 20 characters', () => {
    const message = 'DEMO MODE - SAMPLE DRIVE PLAYING';
    expect(message.length).toBeGreaterThan(20);
    render(<MessageLine message={message} />);
    expect(screen.getByTestId('message-text')).toHaveClass('is-scrolling');
  });
});
