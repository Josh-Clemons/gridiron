import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { seasonsQuery, teamsQuery, usageQuery } from '../api/queries';
import { errorMessage } from '../components/AuthLayout';
import { SeasonNav } from '../components/SeasonNav';
import type { UsageView } from '../components/UsageTable';
import { UsageTable } from '../components/UsageTable';

/**
 * What you have left.
 *
 * A team can be used once per slot and so at most three times a season, which makes
 * this the strategic core of the game — it is what the commissioner keeps an entire
 * hand-maintained `Selection History` tab for, and his disagrees with his own score
 * sheet about once a season. This one is derived from the stored picks, so it cannot
 * drift.
 *
 * Two ways round the same data, switched by a toggle that lives in the URL
 * (`?view=week`) so refresh, back and shared links keep it: by team ("where can I
 * still use KC?") or by week ("what did I play in week 7?").
 */
export function UsagePage() {
  const { leagueId } = useParams({ from: '/_authed/leagues/$leagueId' });
  const search = useSearch({ from: '/_authed/leagues/$leagueId/usage' });
  const navigate = useNavigate();
  const usage = useQuery(usageQuery(Number(leagueId), search.season));
  const teams = useQuery(teamsQuery());
  const seasons = useQuery(seasonsQuery(Number(leagueId)));

  const view: UsageView = search.view === 'week' ? 'week' : 'team';

  if (usage.isPending || teams.isPending) {
    return (
      <Box display="flex" justifyContent="center" py={6}>
        <CircularProgress />
      </Box>
    );
  }

  if (usage.isError) {
    return <Alert severity="error">{errorMessage(usage.error)}</Alert>;
  }

  if (teams.isError) {
    return <Alert severity="error">{errorMessage(teams.error)}</Alert>;
  }

  return (
    <Stack spacing={2}>
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        spacing={1}
        flexWrap="wrap"
        useFlexGap
      >
        <Typography variant="body2" color="text.secondary">
          Each team can be used once in each slot — three times a season at most, and never twice in
          the same slot.
        </Typography>
        <SeasonNav
          season={usage.data.season.year}
          seasons={seasons.data ?? []}
          onChange={(year) => {
            void navigate({
              to: '/leagues/$leagueId/usage',
              params: { leagueId },
              search: { season: year, ...(search.view === 'week' ? { view: 'week' } : {}) },
            });
          }}
        />
      </Stack>

      <ToggleButtonGroup
        exclusive
        size="small"
        value={view}
        onChange={(_event, next: UsageView | null) => {
          // Deselecting the active button yields null; the view always has a value.
          if (next === null) return;
          void navigate({
            to: '/leagues/$leagueId/usage',
            params: { leagueId },
            search: {
              ...(search.season === undefined ? {} : { season: search.season }),
              ...(next === 'week' ? { view: 'week' } : {}),
            },
          });
        }}
        aria-label="Usage view"
      >
        <ToggleButton value="team">By team</ToggleButton>
        <ToggleButton value="week">By week</ToggleButton>
      </ToggleButtonGroup>

      <UsageTable view={view} teams={teams.data} usage={usage.data} />
    </Stack>
  );
}
