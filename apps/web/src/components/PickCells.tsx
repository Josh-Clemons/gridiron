import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import RemoveIcon from '@mui/icons-material/Remove';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import type { LeaguePick } from '@gridiron/contracts';

export interface PickCellProps {
  /** The member's locked pick for this slot, or undefined when the slot is open. */
  readonly pick: LeaguePick | undefined;
}

/**
 * One slot of the standings matrix, dense enough to sit 72 rows deep.
 *
 * The team code is the thing you compare down a column, so it leads. The background
 * says whether the pick was right — green for a win, red for a loss, and no tint at
 * all until the game decides — so a column reads as a strip of results at a glance.
 * On wider screens a small mark beside the code keeps the same signal available
 * without relying on colour alone; phones drop the mark and lean on the colour to
 * keep the column narrow. No logo: 216 of them on a phone is weight a comparison
 * table can't afford.
 */
export function PickCell({ pick }: PickCellProps) {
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
        gap: { xs: 0, sm: 0.25 },
        px: { xs: 0.25, sm: 0.75 },
        py: 0.25,
        borderRadius: 1,
        // Undecided games stay untinted; only a settled result earns a colour.
        bgcolor: (theme) =>
          pick.outcome === 'win'
            ? alpha(theme.palette.success.main, 0.16)
            : pick.outcome === 'loss'
              ? alpha(theme.palette.error.main, 0.14)
              : 'transparent',
      }}
    >
      <Typography variant="caption" sx={{ fontWeight: 700, lineHeight: 1.4 }}>
        {pick.teamId}
      </Typography>
      <Box component="span" sx={{ display: { xs: 'none', sm: 'inline-flex' } }}>
        <OutcomeMark outcome={pick.outcome} />
      </Box>
    </Box>
  );
}

/** What the pick earned: a tick, a cross, or a quiet dash while the game runs. */
function OutcomeMark({ outcome }: { readonly outcome: LeaguePick['outcome'] }) {
  if (outcome === 'win') {
    return <CheckIcon sx={{ fontSize: 14, color: 'success.main' }} aria-label="won" />;
  }
  if (outcome === 'loss') {
    return <CloseIcon sx={{ fontSize: 14, color: 'error.main' }} aria-label="lost" />;
  }
  return <RemoveIcon sx={{ fontSize: 14, color: 'text.disabled' }} aria-label="pending" />;
}
