import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableRow from '@mui/material/TableRow';
import { ThemeProvider } from '@mui/material/styles';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
  it('renders the name and stays quiet when it fits', async () => {
    renderCell('Mark');
    expect(screen.getByText('Mark')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('cell'));
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('reveals the full name when the truncated cell is tapped', async () => {
    const name = 'A Very Long Player Name Indeed';
    renderCell(name);
    const span = screen.getByText(name);

    // Force the overflow the narrow phone column produces, then nudge the resize
    // listener the component uses to re-measure.
    Object.defineProperty(span, 'scrollWidth', { configurable: true, value: 300 });
    Object.defineProperty(span, 'clientWidth', { configurable: true, value: 80 });
    fireEvent(window, new Event('resize'));

    // The whole cell is the tap target, and the tooltip opens above it.
    await userEvent.click(screen.getByRole('cell'));
    expect(await screen.findByRole('tooltip')).toHaveTextContent(name);
  });

  it('flags an unclaimed roster slot with a chip', () => {
    renderCell('Mark', false);
    expect(screen.getByText('Unclaimed')).toBeInTheDocument();
  });
});
