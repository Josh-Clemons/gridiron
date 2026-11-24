import Box from '@mui/material/Box';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { darken, type Theme } from '@mui/material/styles';
import type { LeaguePick, StandingRow } from '@gridiron/contracts';
import { SLOTS, SLOT_POINTS } from '@gridiron/rules';
import { useMemo } from 'react';
import { PickCell } from './PickCells';
import { PlayerCell } from './PlayerCell';

export interface StandingsTableProps {
  /**
   * Rows may carry each member's locked picks for the week. The standings endpoint
   * attaches them; the board's standings do not — its rows are integers-only and
   * the pick page's payload stays small. A row without `picks` shows no slot columns.
   */
  readonly rows: readonly (StandingRow & { readonly picks?: readonly LeaguePick[] })[];
  readonly week: number;
  /**
   * Show only the leaders plus the caller's own row. The pick page uses this; the
   * standings page shows everyone.
   */
  readonly compact?: boolean;
}

const COMPACT_ROWS = 5;
/** Width of the pinned rank column; the player column sticks just to its right. */
const RANK_WIDTH = 28;

// The pinned block (rank + player) needs an OPAQUE background so scrolling cells
// don't show through it. action.selected is translucent, so on the highlighted row we
// blend it onto the paper colour rather than using it raw — otherwise the picks bleed
// through the pinned name when the matrix scrolls sideways.
const pinnedBg = (theme: Theme, isSelf: boolean) =>
  isSelf
    ? darken(theme.palette.background.paper, theme.palette.action.selectedOpacity)
    : theme.palette.background.paper;

/**
 * The league table.
 *
 * When rows carry locked picks, the three slots become columns — 5 / 3 / 1, the
 * slots' point values — so a week reads as a matrix: scan down a column to see who took a team, across a
 * row to see one player's week. Every pick shown is locked (its game has kicked off),
 * so nothing here can be copied before it starts. The rank and player columns pin to
 * the left so the matrix stays readable while it scrolls sideways on a phone.
 */
export function StandingsTable({ rows, week, compact = false }: StandingsTableProps) {
  const visible = useMemo(() => {
    if (!compact) return rows;
    const leaders = rows.slice(0, COMPACT_ROWS);
    const self = rows.find((row) => row.isSelf);
    if (self === undefined || leaders.includes(self)) return leaders;
    return [...leaders, self];
  }, [rows, compact]);

  const showPicks = rows.some((row) => row.picks !== undefined);

  if (rows.length === 0) {
    return <Typography color="text.secondary">Nobody has joined this league yet.</Typography>;
  }

  return (
    <TableContainer>
      <Table size="small" stickyHeader={!compact}>
        <TableHead>
          <TableRow>
            <TableCell
              width={RANK_WIDTH}
              align="center"
              sx={{
                px: 0.5,
                ...(showPicks
                  ? { position: 'sticky', left: 0, zIndex: 3, bgcolor: 'background.paper' }
                  : {}),
              }}
            >
              #
            </TableCell>
            <TableCell
              sx={{
                pl: 1,
                ...(showPicks
                  ? {
                      position: 'sticky',
                      left: RANK_WIDTH,
                      zIndex: 3,
                      bgcolor: 'background.paper',
                      borderRight: '1px solid',
                      borderColor: 'divider',
                    }
                  : {}),
              }}
            >
              Player
            </TableCell>
            {showPicks &&
              SLOTS.map((slot) => (
                <TableCell
                  key={slot}
                  align="center"
                  sx={{ color: `slot.${slot}.main`, px: { xs: 0.25, sm: 0.5 } }}
                >
                  <Typography variant="caption" sx={{ fontWeight: 700 }}>
                    {SLOT_POINTS[slot]}
                  </Typography>
                </TableCell>
              ))}
            <TableCell align="right" sx={{ px: { xs: 0.5, sm: 2 } }}>
              {/* The number lives in the body rows; stacking it under the label here
                  read poorly on phones, so the header is just the label there. */}
              <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                Week {week}
              </Box>
              <Box component="span" sx={{ display: { xs: 'inline', sm: 'none' } }}>
                Wk
              </Box>
            </TableCell>
            <TableCell align="right" sx={{ px: { xs: 1, sm: 2.5 } }}>
              Tot
            </TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {visible.map((row, index) => {
            const bySlot = new Map(row.picks?.map((pick) => [pick.slot, pick]));
            // A gap in the compact view means rows were skipped, not that ranks jumped.
            const gap =
              compact && index > 0 && row.rank - (visible[index - 1]?.rank ?? 0) > 1
                ? { '& td': { borderTop: '2px dotted', borderTopColor: 'divider' } }
                : undefined;

            return (
              <TableRow key={row.memberId} selected={row.isSelf} sx={gap}>
                <TableCell
                  align="center"
                  sx={{
                    px: 0.5,
                    ...(showPicks
                      ? {
                          position: 'sticky',
                          left: 0,
                          zIndex: 2,
                          bgcolor: (theme) => pinnedBg(theme, row.isSelf),
                        }
                      : {}),
                  }}
                >
                  {row.rank}
                </TableCell>
                <PlayerCell
                  name={row.displayName}
                  claimed={row.claimed}
                  isSelf={row.isSelf}
                  sx={{
                    pl: 1,
                    ...(showPicks
                      ? {
                          position: 'sticky',
                          left: RANK_WIDTH,
                          zIndex: 2,
                          bgcolor: (theme: Theme) => pinnedBg(theme, row.isSelf),
                          borderRight: '1px solid',
                          borderColor: 'divider',
                          maxWidth: { xs: 140, sm: 200 },
                        }
                      : {}),
                  }}
                />
                {showPicks &&
                  SLOTS.map((slot) => (
                    <TableCell key={slot} align="center" sx={{ px: { xs: 0.25, sm: 0.5 } }}>
                      <PickCell pick={bySlot.get(slot)} />
                    </TableCell>
                  ))}
                <TableCell align="right" sx={{ px: { xs: 0.5, sm: 2 } }}>
                  {row.weekPoints}
                </TableCell>
                <TableCell align="right" sx={{ px: { xs: 1, sm: 2.5 } }}>
                  <Typography variant="body2" fontWeight={700}>
                    {row.seasonPoints}
                  </Typography>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
