import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import RemoveIcon from '@mui/icons-material/Remove';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import type { LeaguePick } from '@gridiron/contracts';
import type { Slot } from '@gridiron/rules';

export interface PickCellProps {
  readonly slot: Slot;
  /** The member's locked pick for this slot, or undefined when the slot is open. */
  readonly pick: LeaguePick | undefined;
}

/**
 * One slot of the standings matrix, dense enough to sit 72 rows deep.
 *
 * The team code is the thing you compare down a column, so it leads; the outcome is
 * a small mark beside it. The slot's tint carries the Win/Place/Show identity the
 * rest of the app uses, but there is no logo here — 216 of them on a phone is weight
 * and noise the pick grid can afford and a comparison table cannot.
 */
export function PickCell({ slot, pick }: PickCellProps) {
  if (pick === undefined) {
    // Genuinely empty — never picked, or rejected once its game kicked off. Scores 0.
    return (
      <Typography variant="caption" color="text.disabled" aria-label="no pick">
        —
      </Typography>
    );
  }

  return (
    <Box
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.25,
        px: 0.75,
        py: 0.25,
        borderRadius: 1,
        bgcolor: (theme) => alpha(theme.palette.slot[slot].main, 0.12),
      }}
    >
      <Typography variant="caption" sx={{ fontWeight: 700, lineHeight: 1.4 }}>
        {pick.teamId}
      </Typography>
      <OutcomeMark outcome={pick.outcome} />
    </Box>
  );
}

/** What the pick earned: a tick, a cross, or a quiet dash while the game runs. */
function OutcomeMark({ outcome }: { readonly outcome: LeaguePick['outcome'] }) {
  if (outcome === 'win') {
    return <CheckIcon sx={{ fontSize: 14, color: 'success.main' }} aria-label="won" />;
  }
  if (outcome === 'loss') {
    return <CloseIcon sx={{ fontSize: 14, color: 'text.disabled' }} aria-label="lost" />;
  }
  return <RemoveIcon sx={{ fontSize: 14, color: 'text.disabled' }} aria-label="pending" />;
}
