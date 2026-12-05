import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { Pick as WirePick } from '@gridiron/contracts';
import { SLOTS, SLOT_LABELS, type Slot } from '@gridiron/rules';
import { errorMessage } from './AuthLayout';

/**
 * Read-only snapshot of a member's current Win/Place/Show for the selected week.
 *
 * Shown on the correction form so the owner corrects from the truth rather than from
 * memory. All three slots are listed — not just the one being edited — because the rules
 * reject a team already used elsewhere that week, and seeing the whole week avoids that.
 */
export function CurrentPicks({
  picks,
  teams,
  selectedSlot,
  loading,
  error,
}: {
  readonly picks: readonly WirePick[] | undefined;
  readonly teams: readonly { code: string; name: string }[];
  readonly selectedSlot: Slot;
  readonly loading: boolean;
  readonly error: unknown;
}) {
  const teamName = new Map(teams.map((team) => [team.code, team.name]));
  return (
    <Box sx={{ bgcolor: 'action.hover', borderRadius: 1, px: 1.5, py: 1 }}>
      <Typography variant="caption" color="text.secondary" display="block" mb={0.5}>
        Current picks this week
      </Typography>
      {error === undefined ? (
        loading || picks === undefined ? (
          <CircularProgress size={16} />
        ) : (
          <Stack spacing={0.25}>
            {SLOTS.map((value) => {
              const pick = picks.find((entry) => entry.slot === value);
              const selected = value === selectedSlot;
              return (
                <Stack key={value} direction="row" spacing={1} alignItems="baseline">
                  <Typography
                    variant="body2"
                    sx={{ color: `slot.${value}.main`, fontWeight: 600, minWidth: 48 }}
                  >
                    {SLOT_LABELS[value]}
                  </Typography>
                  <Typography variant="body2" fontWeight={selected ? 700 : 400}>
                    {pick === undefined
                      ? 'Empty'
                      : `${pick.teamId} · ${teamName.get(pick.teamId) ?? pick.teamId}`}
                  </Typography>
                </Stack>
              );
            })}
          </Stack>
        )
      ) : (
        <Typography variant="body2" color="error">
          {errorMessage(error)}
        </Typography>
      )}
    </Box>
  );
}
