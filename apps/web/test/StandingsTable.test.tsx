import type { LeaguePick, StandingRow } from '@gridiron/contracts';
import { ThemeProvider } from '@mui/material/styles';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StandingsTable } from '../src/components/StandingsTable';
import { theme } from '../src/theme';

type Row = StandingRow & { readonly picks?: readonly LeaguePick[] };

function pick(
  slot: LeaguePick['slot'],
  teamId: string,
  outcome: LeaguePick['outcome'],
): LeaguePick {
  return { slot, teamId, outcome, points: outcome === 'win' ? 5 : 0 };
}

const rows: Row[] = [
  {
    memberId: 1,
    displayName: 'Mark',
    claimed: true,
    isSelf: false,
    weekPoints: 6,
    seasonPoints: 41,
    rank: 1,
    picks: [pick('win', 'KC', 'win'), pick('place', 'BUF', 'loss'), pick('show', 'SF', 'pending')],
  },
  {
    memberId: 2,
    displayName: 'Josh',
    claimed: true,
    isSelf: true,
    weekPoints: 6,
    seasonPoints: 39,
    rank: 2,
    picks: [pick('win', 'KC', 'win'), pick('place', 'DEN', 'loss')],
  },
];

function renderTable(props: { rows: Row[]; compact?: boolean }) {
  return render(
    <ThemeProvider theme={theme}>
      <StandingsTable rows={props.rows} week={3} compact={props.compact ?? false} />
    </ThemeProvider>,
  );
}

describe('StandingsTable picks matrix', () => {
  it('shows every player’s picks at once as 5/3/1 columns', () => {
    renderTable({ rows });

    // Slot headers label the columns by point value.
    expect(screen.getByRole('columnheader', { name: '5' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: '3' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: '1' })).toBeInTheDocument();

    // Both players took KC at Win — visible simultaneously, no expanding needed.
    expect(screen.getAllByText('KC')).toHaveLength(2);
    expect(screen.getByText('BUF')).toBeInTheDocument();
    expect(screen.getByText('DEN')).toBeInTheDocument();
    expect(screen.getByText('SF')).toBeInTheDocument();

    // No accordion controls remain.
    expect(screen.queryByRole('button', { name: /picks/iu })).not.toBeInTheDocument();
  });

  it('renders an open slot as a dash', () => {
    renderTable({ rows });
    // Josh never picked Show; Mark's Show is pending but filled. Exactly one empty slot.
    expect(screen.getAllByLabelText('no pick')).toHaveLength(1);
  });

  it('marks outcomes', () => {
    renderTable({ rows });
    // KC won for both players; BUF and DEN lost; SF is still pending.
    expect(screen.getAllByLabelText('won')).toHaveLength(2);
    expect(screen.getAllByLabelText('lost')).toHaveLength(2);
    expect(screen.getAllByLabelText('pending')).toHaveLength(1);
  });

  it('omits the slot columns when rows carry no picks (compact pick page)', () => {
    const integersOnly: Row[] = rows.map(({ picks: _picks, ...rest }) => rest);
    renderTable({ rows: integersOnly, compact: true });

    expect(screen.queryByRole('columnheader', { name: '5' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: '3' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: '1' })).not.toBeInTheDocument();
    expect(screen.getByText('Mark')).toBeInTheDocument();
    expect(screen.getByText('Josh')).toBeInTheDocument();
  });

  it('flags unclaimed roster slots with a chip', () => {
    const withUnclaimed: Row[] = rows.map((row) =>
      row.memberId === 2 ? Object.assign({}, row, { claimed: false }) : row,
    );
    renderTable({ rows: withUnclaimed });
    // Only the unclaimed member carries the chip. (It is hidden on phones via a
    // responsive style, which jsdom does not apply — that half is checked on device.)
    expect(screen.getAllByText('Unclaimed')).toHaveLength(1);
  });
});
