import type { Team, TeamUsage } from '@gridiron/contracts';
import { ThemeProvider } from '@mui/material/styles';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { UsageView } from '../src/components/UsageTable';
import { UsageTable } from '../src/components/UsageTable';
import { theme } from '../src/theme';

const teams: Team[] = [
  { code: 'KC', name: 'Kansas City Chiefs', shortName: 'Chiefs' },
  { code: 'BUF', name: 'Buffalo Bills', shortName: 'Bills' },
  { code: 'SF', name: 'San Francisco 49ers', shortName: '49ers' },
];

/**
 * Four-week season. Week 1: KC everywhere (a Trifecta week). Week 2: BUF for Win
 * only. Weeks 3 and 4 untouched. SF never spent, so it is available in every slot.
 */
const usage: TeamUsage = {
  season: { id: 1, year: 2025, weekCount: 4 },
  slots: [
    {
      slot: 'win',
      used: [
        { teamId: 'KC', week: 1 },
        { teamId: 'BUF', week: 2 },
      ],
      remaining: ['SF'],
    },
    { slot: 'place', used: [{ teamId: 'KC', week: 1 }], remaining: ['BUF', 'SF'] },
    { slot: 'show', used: [{ teamId: 'KC', week: 1 }], remaining: ['BUF', 'SF'] },
  ],
};

function renderTable(view: UsageView) {
  render(
    <ThemeProvider theme={theme}>
      <UsageTable view={view} teams={teams} usage={usage} />
    </ThemeProvider>,
  );
}

/** Rows are found by their leading cell, since team codes also appear in week-view chips. */
function rowFor(leading: string): HTMLElement {
  const row = screen
    .getAllByRole('row')
    .find((candidate) => within(candidate).queryAllByRole('cell')[0]?.textContent === leading);
  if (row === undefined) throw new Error(`no row led by ${leading}`);
  return row;
}

function cellsOf(row: HTMLElement): (string | null)[] {
  return within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent);
}

describe('UsageTable (by team)', () => {
  it('labels the columns Team, Win, Place, Show', () => {
    renderTable('team');

    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Team',
      'Win (5)',
      'Place (3)',
      'Show (1)',
    ]);
  });

  it('gives every team a row showing the week each slot was spent', () => {
    renderTable('team');

    // Leading cell is code + short name together.
    const kc = cellsOf(rowFor('KCChiefs'));
    expect(kc.slice(1)).toEqual(['1', '1', '1']);
    expect(cellsOf(rowFor('BUFBills')).slice(1)).toEqual(['2', '—', '—']);
  });

  it('dashes every slot of an unspent team', () => {
    renderTable('team');

    expect(cellsOf(rowFor('SF49ers')).slice(1)).toEqual(['—', '—', '—']);
  });
});

describe('UsageTable (by week)', () => {
  it('labels the first column Week and keeps the slot columns', () => {
    renderTable('week');

    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Week',
      'Win (5)',
      'Place (3)',
      'Show (1)',
    ]);
  });

  it('gives every week of the season a row, even unplayed ones', () => {
    renderTable('week');

    // Header plus one row per week of weekCount — not just the weeks with picks.
    expect(screen.getAllByRole('row')).toHaveLength(5);
  });

  it('puts the played team code in each slot column', () => {
    renderTable('week');

    expect(cellsOf(rowFor('1'))).toEqual(['1', 'KC', 'KC', 'KC']);
    expect(cellsOf(rowFor('2'))).toEqual(['2', 'BUF', '—', '—']);
  });

  it('dashes a week nobody has picked yet', () => {
    renderTable('week');

    expect(cellsOf(rowFor('3'))).toEqual(['3', '—', '—', '—']);
    expect(cellsOf(rowFor('4'))).toEqual(['4', '—', '—', '—']);
  });
});
