import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableRow from '@mui/material/TableRow';
import { ThemeProvider } from '@mui/material/styles';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PlayerCell } from '../src/components/PlayerCell';
import { theme } from '../src/theme';

function renderCell(name: string, claimed = true) {
  return render(
    <ThemeProvider theme={theme}>
      <Table>
        <TableBody>
          <TableRow>
            <PlayerCell name={name} claimed={claimed} isSelf={false} sx={{}} />
          </TableRow>
        </TableBody>
      </Table>
    </ThemeProvider>,
  );
}

describe('PlayerCell', () => {
  it('renders the name without a tooltip when it fits', () => {
    renderCell('Mark');
    const cell = screen.getByText('Mark').closest('td');
    expect(cell).not.toBeNull();
    expect(cell).not.toHaveAttribute('title');
  });

  it('makes the whole cell the tap target once the name truncates', () => {
    const name = 'A Very Long Player Name Indeed';
    renderCell(name);
    const span = screen.getByText(name);
    expect(span.closest('td')).not.toHaveAttribute('title');

    // Force the overflow the narrow phone column produces, then nudge the resize
    // listener the component uses to re-measure.
    Object.defineProperty(span, 'scrollWidth', { configurable: true, value: 300 });
    Object.defineProperty(span, 'clientWidth', { configurable: true, value: 80 });
    fireEvent(window, new Event('resize'));

    // The tooltip wraps the cell (not just the text), so the title lands on the td.
    // Wrapping replaces the DOM node, so re-query rather than reuse the old span.
    expect(screen.getByText(name).closest('td')).toHaveAttribute('title', name);
  });

  it('flags an unclaimed roster slot with a chip', () => {
    renderCell('Mark', false);
    expect(screen.getByText('Unclaimed')).toBeInTheDocument();
  });
});
