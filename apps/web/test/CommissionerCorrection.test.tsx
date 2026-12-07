import type { AdminMember, MemberPicks, Team } from '@gridiron/contracts';
import type { WeekPick } from '@gridiron/rules';
import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CommissionerCorrection } from '../src/components/CommissionerCorrection';
import { theme } from '../src/theme';

/**
 * Week 1 of 2026, entirely in the past: every game is final. A player could not
 * touch anything here — the commissioner can, which is the point of corrections.
 */
const NOW = '2026-09-15T12:00:00Z';

const TEAMS: Team[] = [
  ['KC', 'Kansas City Chiefs', 'Chiefs'],
  ['DEN', 'Denver Broncos', 'Broncos'],
  ['BUF', 'Buffalo Bills', 'Bills'],
  ['NYJ', 'New York Jets', 'Jets'],
  ['SF', 'San Francisco 49ers', '49ers'],
  ['SEA', 'Seattle Seahawks', 'Seahawks'],
].map(([code, name, shortName]) => ({
  code: code ?? '',
  name: name ?? '',
  shortName: shortName ?? '',
}));

const MEMBER: AdminMember = {
  id: 7,
  displayName: 'Player',
  role: 'member',
  claimed: true,
  isSelf: false,
  joinedAt: '2026-08-01T00:00:00Z',
  removedAt: null,
};

const DATA: MemberPicks = {
  season: { id: 1, year: 2026, weekCount: 18 },
  week: 1,
  now: NOW,
  games: [
    {
      id: 1,
      week: 1,
      homeTeam: 'DEN',
      awayTeam: 'KC',
      kickoff: '2026-09-11T00:15:00Z',
      status: 'final',
      winner: 'KC',
      locked: true,
      spread: null,
      overUnder: null,
    },
    {
      id: 2,
      week: 1,
      homeTeam: 'NYJ',
      awayTeam: 'BUF',
      kickoff: '2026-09-13T17:00:00Z',
      status: 'final',
      winner: 'BUF',
      locked: true,
      spread: null,
      overUnder: null,
    },
    {
      id: 3,
      week: 1,
      homeTeam: 'SEA',
      awayTeam: 'SF',
      kickoff: '2026-09-13T20:05:00Z',
      status: 'final',
      winner: 'SF',
      locked: true,
      spread: null,
      overUnder: null,
    },
  ],
  picks: [
    {
      slot: 'win',
      week: 1,
      teamId: 'BUF',
      source: 'app',
      outcome: 'win',
      points: 5,
      locked: true,
      updatedAt: NOW,
    },
    {
      slot: 'place',
      week: 1,
      teamId: 'KC',
      source: 'app',
      outcome: 'win',
      points: 3,
      locked: true,
      updatedAt: NOW,
    },
  ],
  usage: [
    {
      slot: 'win',
      used: [
        { teamId: 'BUF', week: 1 },
        { teamId: 'SF', week: 2 },
      ],
      remaining: [],
    },
    { slot: 'place', used: [{ teamId: 'KC', week: 1 }], remaining: [] },
    { slot: 'show', used: [], remaining: [] },
  ],
};

vi.mock('../src/api/queries', () => ({
  memberPicksQuery: (leagueId: number, season: number, memberId: number, week: number) => ({
    queryKey: ['admin-member-picks', leagueId, season, memberId, week],
    queryFn: () => Promise.resolve(DATA),
  }),
}));

function renderCorrection({
  selectMember = true,
  currentWeek = 1,
}: { selectMember?: boolean; currentWeek?: number } = {}) {
  const onCorrect = vi
    .fn<
      (memberId: number, week: number, picks: readonly WeekPick[], reason: string) => Promise<void>
    >()
    .mockResolvedValue(undefined);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  render(
    <QueryClientProvider client={client}>
      <ThemeProvider theme={theme}>
        <CommissionerCorrection
          leagueId={1}
          members={[MEMBER]}
          teams={TEAMS}
          seasons={[{ year: 2026, weekCount: 18, currentWeek }]}
          season={2026}
          corrections={[]}
          correctionsLoading={false}
          correctionsError={undefined}
          onSeasonChange={vi.fn()}
          onCorrect={onCorrect}
        />
      </ThemeProvider>
    </QueryClientProvider>,
  );

  const user = userEvent.setup();
  const ready = (async () => {
    if (selectMember) {
      await user.click(screen.getByRole('combobox', { name: 'Member' }));
      await user.click(await screen.findByRole('option', { name: 'Player' }));
    }
    return { onCorrect, user };
  })();

  return { onCorrect, user, ready };
}

describe('CommissionerCorrection', () => {
  it('shows nothing to correct until a member is deliberately chosen', async () => {
    const { ready } = renderCorrection({ selectMember: false });
    await ready;

    expect(screen.getByText('Choose a member to see and correct their week.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Win slot' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save corrections' })).toBeDisabled();
  });

  it('defaults the week to the season’s current week', async () => {
    const { ready } = renderCorrection({ selectMember: false, currentWeek: 5 });
    await ready;

    expect(screen.getByRole('combobox', { name: 'Week' })).toHaveTextContent('Week 5');
  });

  it('keeps every slot editable after kickoff — corrections bypass the lock', async () => {
    const { ready } = renderCorrection();
    await ready;

    expect(await screen.findByRole('button', { name: 'Win slot' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Place slot' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show slot' })).toBeInTheDocument();
    expect(screen.getByText('BUF')).toBeInTheDocument();
    expect(screen.getByText('KC')).toBeInTheDocument();
  });

  it('stages an edit, requires a reason, and saves the whole change at once', async () => {
    const { user, onCorrect } = await renderCorrection().ready;

    await user.click(await screen.findByRole('button', { name: 'Show slot' }));
    // Every game is final, yet SEA is selectable — the lock is bypassed, not the rules.
    await user.click(screen.getByRole('button', { name: /Seattle Seahawks/u }));

    expect(screen.getByText('Unsaved')).toBeInTheDocument();
    expect(screen.getByText('Empty → SEA')).toBeInTheDocument();

    const save = screen.getByRole('button', { name: 'Save 1 correction' });
    expect(save).toBeDisabled();

    await user.type(screen.getByLabelText(/Reason/u), 'Player texted after the deadline.');
    expect(save).toBeEnabled();
    await user.click(save);

    await waitFor(() => {
      expect(onCorrect).toHaveBeenCalledExactlyOnceWith(
        7,
        1,
        [{ slot: 'show', teamId: 'SEA' }],
        'Player texted after the deadline.',
      );
    });
  });

  it('walks a Win↔Place swap through staged edits, validating against the staged state', async () => {
    const { user, onCorrect } = await renderCorrection().ready;

    // Clear Place first: KC is greyed out at Win while Place still holds it.
    await user.click(await screen.findByRole('button', { name: 'Place slot' }));
    await user.click(screen.getByRole('button', { name: 'Clear this pick' }));

    await user.click(screen.getByRole('button', { name: 'Win slot' }));
    const kc = screen.getByRole('button', { name: /Kansas City Chiefs/u });
    expect(kc).toBeEnabled(); // Place is staged empty, so KC is legal here now
    await user.click(kc);

    await user.click(screen.getByRole('button', { name: 'Place slot' }));
    const buf = screen.getByRole('button', { name: /Buffalo Bills/u });
    expect(buf).toBeEnabled(); // Win is staged KC, so BUF is free for Place
    await user.click(buf);

    expect(screen.getByText('BUF → KC')).toBeInTheDocument();
    expect(screen.getByText('KC → BUF')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Reason/u), 'Slots were sent in the wrong order.');
    await user.click(screen.getByRole('button', { name: 'Save 2 corrections' }));

    await waitFor(() => {
      expect(onCorrect).toHaveBeenCalledExactlyOnceWith(
        7,
        1,
        [
          { slot: 'win', teamId: 'KC' },
          { slot: 'place', teamId: 'BUF' },
        ],
        'Slots were sent in the wrong order.',
      );
    });
  });

  it('still enforces once-per-slot-per-season with the rule’s own wording', async () => {
    const { user } = await renderCorrection().ready;

    await user.click(await screen.findByRole('button', { name: 'Win slot' }));

    expect(screen.getByRole('button', { name: /San Francisco 49ers/u })).toBeDisabled();
    expect(screen.getByText(/SF was already used at Win in week 2/u)).toBeInTheDocument();
  });

  it('discards staged edits without calling the API', async () => {
    const { user, onCorrect } = await renderCorrection().ready;

    await user.click(await screen.findByRole('button', { name: 'Show slot' }));
    await user.click(screen.getByRole('button', { name: /Seattle Seahawks/u }));
    expect(screen.getByText('Unsaved')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Discard changes' }));

    expect(screen.queryByText('Unsaved')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save corrections' })).toBeDisabled();
    expect(onCorrect).not.toHaveBeenCalled();
  });

  it('undoes a single staged slot and drops it from the save', async () => {
    const { user, onCorrect } = await renderCorrection().ready;

    await user.click(await screen.findByRole('button', { name: 'Show slot' }));
    await user.click(screen.getByRole('button', { name: /Seattle Seahawks/u }));
    await user.click(screen.getByRole('button', { name: 'Place slot' }));
    await user.click(screen.getByRole('button', { name: 'Clear this pick' }));
    expect(screen.getByRole('button', { name: 'Save 2 corrections' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Undo Place change' }));

    await user.type(screen.getByLabelText(/Reason/u), 'Only the show pick was wrong.');
    await user.click(screen.getByRole('button', { name: 'Save 1 correction' }));

    await waitFor(() => {
      expect(onCorrect).toHaveBeenCalledExactlyOnceWith(
        7,
        1,
        [{ slot: 'show', teamId: 'SEA' }],
        'Only the show pick was wrong.',
      );
    });
  });
});
