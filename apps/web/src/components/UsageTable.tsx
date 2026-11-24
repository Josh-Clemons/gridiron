import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import type { Slot, Team, TeamUsage } from '@gridiron/contracts';
import { SLOTS, SLOT_LABELS, SLOT_POINTS } from '@gridiron/rules';

/** Which way round the usage grid runs. */
export type UsageView = 'team' | 'week';

export interface UsageTableProps {
  readonly view: UsageView;
  readonly teams: readonly Team[];
  readonly usage: TeamUsage;
}

/**
 * The same spends, two ways round.
 *
 * `team` (the default) puts all 32 teams as rows and the three slots as columns:
 * a colored week number means spent, a quiet dash means available. Scanning a row
 * answers "where can I still use KC?" in one glance.
 *
 * `week` inverts it — one row per week of the season, the team code in each slot's
 * column — answering "what did I play in week 7?". That is the commissioner's
 * hand-maintained `Selection History` tab, chronologically, derived from the stored
 * picks so it cannot drift. Either way it is four columns, which fits a phone
 * without sideways scrolling.
 */
export function UsageTable({ view, teams, usage }: UsageTableProps) {
  // team code → slot → week spent. Absent means still available in that slot.
  const spent = new Map<string, Partial<Record<Slot, number>>>();
  // week → slot → team code played. Absent means the slot went unused that week.
  const played = new Map<number, Partial<Record<Slot, string>>>();
  for (const entry of usage.slots) {
    for (const use of entry.used) {
      const teamRow = spent.get(use.teamId) ?? {};
      teamRow[entry.slot] = use.week;
      spent.set(use.teamId, teamRow);

      const weekRow = played.get(use.week) ?? {};
      weekRow[entry.slot] = use.teamId;
      played.set(use.week, weekRow);
    }
  }

  return (
    <Paper variant="outlined">
      <TableContainer>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>{view === 'team' ? 'Team' : 'Week'}</TableCell>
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
            {view === 'team'
              ? teams.map((team) => (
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
                    {SLOTS.map((slot) => (
                      <SlotCell key={slot} slot={slot} value={spent.get(team.code)?.[slot]} />
                    ))}
                  </TableRow>
                ))
              : Array.from({ length: usage.season.weekCount }, (_, index) => index + 1).map(
                  (week) => (
                    <TableRow key={week}>
                      <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>{week}</TableCell>
                      {SLOTS.map((slot) => (
                        <SlotCell key={slot} slot={slot} value={played.get(week)?.[slot]} />
                      ))}
                    </TableRow>
                  ),
                )}
          </TableBody>
        </Table>
      </TableContainer>
    </Paper>
  );
}

/** One grid cell: a slot-colored chip when spent, a quiet dash when not. */
function SlotCell({
  slot,
  value,
}: {
  readonly slot: Slot;
  readonly value?: number | string | undefined;
}) {
  return (
    <TableCell align="center">
      {value === undefined ? (
        <Typography variant="body2" color="text.disabled">
          —
        </Typography>
      ) : (
        <Box
          component="span"
          sx={{
            display: 'inline-block',
            minWidth: 28,
            px: 0.5,
            py: 0.25,
            borderRadius: 1,
            bgcolor: `slot.${slot}.main`,
            color: `slot.${slot}.contrastText`,
            fontWeight: 700,
            fontSize: '0.8125rem',
            lineHeight: 1.4,
          }}
        >
          {value}
        </Box>
      )}
    </TableCell>
  );
}
