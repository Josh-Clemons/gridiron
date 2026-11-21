import { ThemeProvider } from '@mui/material/styles';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PlayerName } from '../src/components/PlayerName';
import { theme } from '../src/theme';

function renderName(name: string) {
  return render(
    <ThemeProvider theme={theme}>
      <PlayerName name={name} />
    </ThemeProvider>,
  );
}

describe('PlayerName', () => {
  it('renders the name without a tooltip when it fits', () => {
    renderName('Mark');
    const el = screen.getByText('Mark');
    expect(el).toBeInTheDocument();
    expect(el).not.toHaveAttribute('title');
  });

  it('offers the full name as a tooltip once the text is truncated', () => {
    const name = 'A Very Long Player Name Indeed';
    renderName(name);
    const el = screen.getByText(name);
    // Fits initially — jsdom reports zero widths, so nothing is truncated yet.
    expect(el).not.toHaveAttribute('title');

    // Force the overflow the narrow phone column produces, then nudge the resize
    // listener the component uses to re-measure.
    Object.defineProperty(el, 'scrollWidth', { configurable: true, value: 300 });
    Object.defineProperty(el, 'clientWidth', { configurable: true, value: 80 });
    fireEvent(window, new Event('resize'));

    // Overflowing now: a tooltip is wired to the name (revealed on tap / hover / focus).
    // Wrapping in the tooltip replaces the DOM node, so re-query rather than reuse `el`.
    expect(screen.getByText(name)).toHaveAttribute('title', name);
  });
});
