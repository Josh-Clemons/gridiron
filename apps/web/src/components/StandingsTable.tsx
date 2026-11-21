import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import type { LeaguePick, StandingRow } from '@gridiron/contracts';
import { SLOTS, SLOT_LABELS } from '@gridiron/rules';
import { useMemo } from 'react';
import { PickCell } from './PickCells';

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
const RANK_WIDTH = 40;

// The pinned block (rank + player) needs an opaque background so scrolling cells
// don't show through it, and it must match the row's own highlight when it's you.
const pinnedBg = (isSelf: boolean) => (isSelf ? 'action.selected' : 'background.paper');

/**
 * The league table.
 *
 * When rows carry locked picks, the three slots become columns — Win / Place / Show
 * — so a week reads as a matrix: scan down a column to see who took a team, across a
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
              sx={
                showPicks
                  ? { position: 'sticky', left: 0, zIndex: 3, bgcolor: 'background.paper' }
                  : undefined
              }
            >
              #
            </TableCell>
            <TableCell
              sx={
                showPicks
                  ? {
                      position: 'sticky',
                      left: RANK_WIDTH,
                      zIndex: 3,
                      bgcolor: 'background.paper',
                      borderRight: '1px solid',
                      borderColor: 'divider',
                    }
                  : undefined
              }
            >
              Player
            </TableCell>
            {showPicks &&
              SLOTS.map((slot) => (
                <TableCell key={slot} align="center" sx={{ color: `slot.${slot}.main` }}>
                  <Typography variant="caption" sx={{ fontWeight: 700 }}>
                    {SLOT_LABELS[slot]}
                  </Typography>
                </TableCell>
              ))}
            <TableCell align="right">Wk {week}</TableCell>
            <TableCell align="right">Season</TableCell>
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
                  sx={
                    showPicks
                      ? { position: 'sticky', left: 0, zIndex: 2, bgcolor: pinnedBg(row.isSelf) }
                      : undefined
                  }
                >
                  {row.rank}
                </TableCell>
                <TableCell
                  sx={
                    showPicks
                      ? {
                          position: 'sticky',
                          left: RANK_WIDTH,
                          zIndex: 2,
                          bgcolor: pinnedBg(row.isSelf),
                          borderRight: '1px solid',
                          borderColor: 'divider',
                          maxWidth: 200,
                        }
                      : undefined
                  }
                >
                  <Box display="flex" alignItems="center" gap={0.75}>
                    <Typography variant="body2" fontWeight={row.isSelf ? 700 : 400} noWrap>
                      {row.displayName}
                    </Typography>
                    {!row.claimed && (
                      // A roster slot the importer created that nobody has registered
                      // against yet. Their picks and score are real; the account isn't.
                      <Chip label="Unclaimed" size="small" variant="outlined" />
                    )}
                  </Box>
                </TableCell>
                {showPicks &&
                  SLOTS.map((slot) => (
                    <TableCell key={slot} align="center" sx={{ px: 0.5 }}>
                      <PickCell slot={slot} pick={bySlot.get(slot)} />
                    </TableCell>
                  ))}
                <TableCell align="right">{row.weekPoints}</TableCell>
                <TableCell align="right">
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
