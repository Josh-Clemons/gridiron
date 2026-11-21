import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import type { Slot } from '@gridiron/contracts';
import { SLOTS, SLOT_LABELS, SLOT_POINTS } from '@gridiron/rules';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { seasonsQuery, teamsQuery, usageQuery } from '../api/queries';
import { errorMessage } from '../components/AuthLayout';
import { SeasonNav } from '../components/SeasonNav';

/**
 * What you have left.
 *
 * A team can be used once per slot and so at most three times a season, which makes
 * this the strategic core of the game — it is what the commissioner keeps an entire
 * hand-maintained `Selection History` tab for, and his disagrees with his own score
 * sheet about once a season. This one is derived from the stored picks, so it cannot
 * drift.
 *
 * All 32 teams as rows, the three slots as columns: a colored week number means
 * spent, a quiet dash means available. Scanning a row answers "where can I still
 * use KC?" in one glance; four columns fit a phone without sideways scrolling.
 */
export function UsagePage() {
  const { leagueId } = useParams({ from: '/_authed/leagues/$leagueId' });
  const search = useSearch({ from: '/_authed/leagues/$leagueId/usage' });
  const navigate = useNavigate();
  const usage = useQuery(usageQuery(Number(leagueId), search.season));
  const teams = useQuery(teamsQuery());
  const seasons = useQuery(seasonsQuery(Number(leagueId)));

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

  // code → slot → week spent. Absent means still available in that slot.
  const spent = new Map<string, Partial<Record<Slot, number>>>();
  for (const entry of usage.data.slots) {
    for (const use of entry.used) {
      const row = spent.get(use.teamId) ?? {};
      row[entry.slot] = use.week;
      spent.set(use.teamId, row);
    }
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
              search: { season: year },
            });
          }}
        />
      </Stack>

      <Paper variant="outlined">
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Team</TableCell>
                {SLOTS.map((slot) => (
                  <TableCell key={slot} align="center" sx={{ color: `slot.${slot}.main` }}>
                    <Typography variant="caption" sx={{ fontWeight: 700 }}>
                      {SLOT_LABELS[slot]}
                      <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                        {' '}
                        ({SLOT_POINTS[slot]})
                      </Box>
                    </Typography>
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {teams.data.map((team) => (
                <TableRow key={team.code}>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    <Box component="span" sx={{ fontWeight: 700 }}>
                      {team.code}
                    </Box>
                    <Box
                      component="span"
                      sx={{ display: { xs: 'none', sm: 'inline' }, ml: 1 }}
                      color="text.secondary"
                    >
                      {team.shortName}
                    </Box>
                  </TableCell>
                  {SLOTS.map((slot) => {
                    const week = spent.get(team.code)?.[slot];
                    return (
                      <TableCell key={slot} align="center">
                        {week === undefined ? (
                          <Typography variant="body2" color="text.disabled">
                            —
                          </Typography>
                        ) : (
                          <Box
                            component="span"
                            sx={{
                              display: 'inline-block',
                              minWidth: 28,
                              py: 0.25,
                              borderRadius: 1,
                              bgcolor: `slot.${slot}.main`,
                              color: `slot.${slot}.contrastText`,
                              fontWeight: 700,
                              fontSize: '0.8125rem',
                              lineHeight: 1.4,
                            }}
                          >
                            {week}
                          </Box>
                        )}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
    </Stack>
  );
}
