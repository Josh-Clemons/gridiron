import SendIcon from '@mui/icons-material/Send';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import type { Team } from '@gridiron/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useEffect, useMemo, useState } from 'react';
import { emailPicksToCommissioner, usePickMutations } from '../api/mutations';
import { boardQuery, leagueQuery, teamsQuery, usageQuery } from '../api/queries';
import { errorMessage } from '../components/AuthLayout';
import { PickGrid } from '../components/PickGrid';
import { ScoreSummary } from '../components/ScoreSummary';
import { StandingsTable } from '../components/StandingsTable';
import { useToast } from '../components/Toast';
import { WeekNav } from '../components/WeekNav';
import { seasonPicksFrom } from '../lib/board';
import { useServerClock } from '../lib/clock';

/**
 * One week at a time.
 *
 * That's a load-bearing decision, not a simplification: 72 members over 18 weeks is
 * roughly 3,900 picks, and the old app shipped all of them on every page load. This
 * fetches one week — games, your three picks, everyone's totals as integers — and
 * week navigation is the primary interaction.
 */
export function PickPage() {
  const { leagueId } = useParams({ from: '/_authed/leagues/$leagueId' });
  const id = Number(leagueId);
  const search = useSearch({ from: '/_authed/leagues/$leagueId/' });
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const board = useQuery(boardQuery(id, search.season, search.week));
  const usage = useQuery(usageQuery(id, search.season));
  const teams = useQuery(teamsQuery());
  // The league data is already cached by LeagueLayout, so this is free — it tells the
  // pick page whether a commissioner email has been configured for the button below.
  const league = useQuery(leagueQuery(id));
  const toast = useToast();
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);

  /**
   * Land on the live week, then say so in the URL.
   *
   * The first load asks the server which week is open; from then on the week is
   * explicit, which makes the page linkable and gives every optimistic write a
   * deterministic cache key to update.
   */
  const resolvedWeek = board.data?.week;
  useEffect(() => {
    if (search.week !== undefined || resolvedWeek === undefined || board.data === undefined) return;
    queryClient.setQueryData(boardQuery(id, search.season, resolvedWeek).queryKey, board.data);
    void navigate({
      to: '/leagues/$leagueId',
      params: { leagueId },
      search: { ...search, week: resolvedWeek },
      replace: true,
    });
  }, [resolvedWeek, search, board.data, id, leagueId, navigate, queryClient]);

  const now = useServerClock(board.data?.now);

  const teamsByCode = useMemo(
    () => new Map<string, Team>((teams.data ?? []).map((team) => [team.code, team])),
    [teams.data],
  );

  const seasonPicks = useMemo(
    () => seasonPicksFrom(usage.data, board.data),
    [usage.data, board.data],
  );

  const week = search.week ?? resolvedWeek ?? 1;
  const { setPick, clearPick } = usePickMutations(id, search.season, week);
  const canEmail = league.data?.hasCommissionerEmail ?? false;
  const sendPicks = useMutation({
    mutationFn: () => emailPicksToCommissioner(id, search.season, week),
    onSuccess: () => {
      toast.show('Your picks are on their way to the commissioner', 'success');
      setEmailDialogOpen(false);
      // Refetch so `picksEmailed` flips and the button disables immediately.
      void queryClient.invalidateQueries({ queryKey: ['board', id] });
    },
    onError: (error) => {
      toast.show(errorMessage(error), 'error');
    },
  });

  if (board.isPending) {
    return (
      <Box display="flex" justifyContent="center" py={6}>
        <CircularProgress />
      </Box>
    );
  }

  if (board.isError) {
    return <Alert severity="error">{errorMessage(board.error)}</Alert>;
  }

  const self = board.data.standings.find((row) => row.isSelf);

  // The email button mirrors the server's guards, each with its own explanation.
  const emailBlocked = !canEmail
    ? 'The commissioner has not set an email address'
    : board.data.week < board.data.openWeek
      ? 'Past weeks cannot be emailed'
      : board.data.picks.length < 3
        ? 'Make all three picks first'
        : board.data.picksEmailed
          ? 'These picks have already been sent — change a pick to send again'
          : null;

  return (
    <Stack spacing={2}>
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        flexWrap="wrap"
        useFlexGap
      >
        <WeekNav
          week={board.data.week}
          weekCount={board.data.season.weekCount}
          onChange={(next) => {
            void navigate({
              to: '/leagues/$leagueId',
              params: { leagueId },
              search: { ...search, week: next },
            });
          }}
        />
        <Typography variant="body2" color="text.secondary">
          {board.data.season.year} season
        </Typography>
      </Stack>

      {board.data.seasonComplete && (
        <Alert severity="success">
          <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap" useFlexGap>
            <Typography variant="body2">
              The {board.data.season.year} season is complete.
            </Typography>
            <Link to="/leagues/$leagueId/standings" params={{ leagueId }} search={{ ...search }}>
              Final standings
            </Link>
            <Link to="/leagues/$leagueId/champions" params={{ leagueId }} search={{}}>
              Champions
            </Link>
          </Stack>
        </Alert>
      )}

      <ScoreSummary
        weekScore={board.data.weekScore}
        seasonPoints={board.data.seasonPoints}
        rank={self?.rank}
        memberCount={board.data.standings.length}
      />

      <Box display="flex" justifyContent="flex-end">
        <Tooltip title={emailBlocked ?? "Email this week's picks to the commissioner"}>
          <span>
            <Button
              variant="outlined"
              startIcon={<SendIcon />}
              disabled={emailBlocked !== null}
              loading={sendPicks.isPending}
              onClick={() => {
                setEmailDialogOpen(true);
              }}
            >
              Email picks to commissioner
            </Button>
          </span>
        </Tooltip>
      </Box>

      <Dialog
        open={emailDialogOpen}
        onClose={() => {
          setEmailDialogOpen(false);
        }}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Email picks to commissioner?</DialogTitle>
        <DialogContent>
          <Typography>
            Your Week {week} picks will be emailed to the commissioner. You'll be copied on the
            email so you have a record of what was sent.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setEmailDialogOpen(false);
            }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            loading={sendPicks.isPending}
            onClick={() => {
              sendPicks.mutate();
            }}
          >
            Send email
          </Button>
        </DialogActions>
      </Dialog>

      {board.data.games.length === 0 ? (
        <Alert severity="info">No games are scheduled for week {board.data.week} yet.</Alert>
      ) : (
        <PickGrid
          board={board.data}
          seasonPicks={seasonPicks}
          teams={teamsByCode}
          now={now}
          onSelect={(slot, teamId) => {
            setPick.mutate({ slot, teamId, teamName: teamsByCode.get(teamId)?.name ?? teamId });
          }}
          onClear={(slot) => {
            clearPick.mutate(slot);
          }}
        />
      )}

      <Paper variant="outlined" sx={{ p: 2 }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" mb={1}>
          <Typography variant="h3">Standings</Typography>
          <Link to="/leagues/$leagueId/standings" params={{ leagueId }} search={{ ...search }}>
            See all {board.data.standings.length}
          </Link>
        </Stack>
        <StandingsTable rows={board.data.standings} week={board.data.week} compact />
      </Paper>
    </Stack>
  );
}
