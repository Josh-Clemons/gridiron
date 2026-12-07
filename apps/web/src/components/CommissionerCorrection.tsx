import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import UndoIcon from '@mui/icons-material/Undo';
import type { AdminMember, Correction, Pick as WirePick, Team } from '@gridiron/contracts';
import {
  applyWeekPicks,
  findGame,
  scoreWeek,
  type Slot,
  SLOT_LABELS,
  SLOTS,
  type WeekPick,
} from '@gridiron/rules';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { memberPicksQuery } from '../api/queries';
import { toRulesGames, toRulesPicks } from '../lib/board';
import { useServerClock } from '../lib/clock';
import { errorMessage } from './AuthLayout';
import { CorrectionHistory } from './CorrectionHistory';
import { SlotCard } from './SlotCard';
import { TeamPickerDialog } from './TeamPickerDialog';

/**
 * The commissioner's correction surface — the player's pick page, aimed at someone
 * else's week.
 *
 * Same three slot cards, same team picker, same legality engine (`availableTeamsFor`
 * from `@gridiron/rules`) — the only rule relaxed is the kickoff lock, which is the
 * entire point of a correction. Edits are *staged*: the owner can adjust all three
 * slots (a Win↔Place swap included), see the week they would leave behind, and save
 * once. The API applies the whole week atomically and logs one audit row per changed
 * slot, all sharing the reason typed here.
 */
export function CommissionerCorrection({
  leagueId,
  members,
  teams,
  seasons,
  season,
  corrections,
  correctionsLoading,
  correctionsError,
  onSeasonChange,
  onCorrect,
}: {
  readonly leagueId: number;
  readonly members: readonly AdminMember[];
  readonly teams: readonly Team[];
  readonly seasons: readonly { year: number; weekCount: number; currentWeek: number }[];
  readonly season: number | undefined;
  readonly corrections: readonly Correction[];
  readonly correctionsLoading: boolean;
  readonly correctionsError: unknown;
  readonly onSeasonChange: (season: number) => void;
  readonly onCorrect: (
    memberId: number,
    week: number,
    picks: readonly WeekPick[],
    reason: string,
  ) => Promise<void>;
}) {
  const [memberId, setMemberId] = useState<number | ''>('');
  const [week, setWeek] = useState<number | undefined>(undefined);
  const [openSlot, setOpenSlot] = useState<Slot | undefined>();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Staged edits: slot → the team it should hold (`null` clears). Only edited slots
   * appear; a slot set back to its saved value is removed, so "changed" always means
   * changed. Cleared when the target changes or a save lands — never on a plain
   * refetch, so a background refresh can't clobber an edit in progress.
   */
  const [staged, setStaged] = useState<Partial<Record<Slot, string | null>>>({});

  const seasonEntry = seasons.find((entry) => entry.year === season);
  const weekCount = seasonEntry?.weekCount ?? 18;
  // No fallback member on purpose: the commissioner must choose who they are
  // correcting, so a stray save can never land on whoever happened to sort first.
  const targetId = memberId === '' ? undefined : memberId;
  // Default to the season's live week; an explicit choice wins until the target changes.
  const targetWeek = Math.min(week ?? seasonEntry?.currentWeek ?? 1, weekCount);

  const memberPicks = useQuery({
    ...memberPicksQuery(leagueId, season, targetId ?? 0, targetWeek),
    enabled: targetId !== undefined && season !== undefined,
  });
  const data = memberPicks.data;

  const selection = `${targetId ?? ''}:${targetWeek}:${season ?? ''}`;
  useEffect(() => {
    setStaged({});
    setOpenSlot(undefined);
    setError(null);
  }, [selection]);

  const now = useServerClock(data?.now);
  const games = useMemo(() => toRulesGames(data?.games ?? []), [data?.games]);
  const teamsByCode = useMemo(() => new Map(teams.map((team) => [team.code, team])), [teams]);
  const odds = useMemo(
    () =>
      new Map(
        (data?.games ?? []).map((game) => [
          String(game.id),
          { spread: game.spread, overUnder: game.overUnder },
        ]),
      ),
    [data?.games],
  );

  const savedPicks = useMemo(() => data?.picks ?? [], [data?.picks]);
  const savedBySlot = useMemo(
    () => new Map(savedPicks.map((pick) => [pick.slot, pick])),
    [savedPicks],
  );

  /**
   * The member's whole season, with the freshest copy of the target week — the same
   * trick the player page uses (`seasonPicksFrom`): usage covers other weeks, the
   * picks response covers this one.
   */
  const seasonPicks = useMemo(() => {
    const fromUsage = (data?.usage ?? []).flatMap((entry) =>
      entry.used.map((use) => ({ week: use.week, slot: entry.slot, teamId: use.teamId })),
    );
    return [...fromUsage.filter((pick) => pick.week !== targetWeek), ...toRulesPicks(savedPicks)];
  }, [data?.usage, savedPicks, targetWeek]);

  const stagedEntries = useMemo<WeekPick[]>(
    () =>
      SLOTS.filter((slot) => slot in staged).map((slot) => ({
        slot,
        teamId: staged[slot] ?? null,
      })),
    [staged],
  );
  const changedCount = stagedEntries.length;

  /** The season as it would stand after saving — what every legality check judges. */
  const effectivePicks = useMemo(
    () => applyWeekPicks(seasonPicks, targetWeek, stagedEntries),
    [seasonPicks, targetWeek, stagedEntries],
  );
  const effectiveScore = useMemo(
    () => scoreWeek(targetWeek, effectivePicks, games),
    [targetWeek, effectivePicks, games],
  );

  /**
   * What a card shows: the saved pick, or — for a staged slot — the pick it would
   * become, scored by the same engine so the outcome chips and week total preview the
   * save. The "Unsaved" chip keeps the two states impossible to confuse.
   */
  const displayPick = (slot: Slot): WirePick | undefined => {
    const saved = savedBySlot.get(slot);
    if (!(slot in staged)) return saved;
    const teamId = staged[slot];
    if (teamId === null || teamId === undefined) return undefined;
    const slotScore = effectiveScore.slots.find((entry) => entry.slot === slot);
    return {
      slot,
      week: targetWeek,
      teamId,
      source: 'correction',
      outcome: slotScore?.outcome ?? 'pending',
      points: slotScore?.points ?? 0,
      locked: false,
      updatedAt: saved?.updatedAt ?? now.toISOString(),
    };
  };

  const stage = (slot: Slot, teamId: string | null): void => {
    setStaged((current) => {
      const next = { ...current };
      if (teamId === (savedBySlot.get(slot)?.teamId ?? null)) {
        delete next[slot]; // back to the saved value — no change to save
      } else {
        next[slot] = teamId;
      }
      return next;
    });
  };

  const unstage = (slot: Slot): void => {
    setStaged((current) => {
      const next = { ...current };
      delete next[slot];
      return next;
    });
  };

  const submit = async (event: { preventDefault: () => void }): Promise<void> => {
    event.preventDefault();
    if (targetId === undefined || changedCount === 0 || reason.trim().length < 3) return;
    setSubmitting(true);
    setError(null);
    try {
      await onCorrect(targetId, targetWeek, stagedEntries, reason.trim());
      setStaged({});
      setReason('');
    } catch (submitError) {
      // Staged edits and the reason survive a failed save so the owner can retry.
      setError(errorMessage(submitError));
    } finally {
      setSubmitting(false);
    }
  };

  const currentTeamId =
    openSlot === undefined
      ? undefined
      : openSlot in staged
        ? (staged[openSlot] ?? undefined)
        : savedBySlot.get(openSlot)?.teamId;

  return (
    <Stack spacing={2}>
      <Card variant="outlined" sx={{ p: { xs: 1.5, sm: 2 } }}>
        <Typography variant="h3" mb={0.5}>
          Correct a week
        </Typography>
        <Typography variant="body2" color="text.secondary" mb={2}>
          Adjust any or all three slots, then save once. Corrections bypass kickoff locks but still
          use every other pick rule. Each changed slot is logged with your reason.
        </Typography>
        <Box
          component="form"
          onSubmit={(event) => {
            void submit(event);
          }}
        >
          <Stack spacing={1.5}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
              <TextField
                select
                label="Season"
                value={season ?? ''}
                onChange={(event) => {
                  onSeasonChange(Number(event.target.value));
                }}
                fullWidth
                disabled={seasons.length === 0}
              >
                {seasons.map((entry) => (
                  <MenuItem key={entry.year} value={entry.year}>
                    {entry.year}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                label="Member"
                value={targetId ?? ''}
                onChange={(event) => {
                  setMemberId(Number(event.target.value));
                }}
                fullWidth
                disabled={members.length === 0}
              >
                <MenuItem value="" disabled>
                  Choose a member…
                </MenuItem>
                {members.map((member) => (
                  <MenuItem key={member.id} value={member.id}>
                    {member.displayName}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                label="Week"
                value={targetWeek}
                onChange={(event) => {
                  setWeek(Number(event.target.value));
                }}
                fullWidth
              >
                {Array.from({ length: weekCount }, (_, index) => index + 1).map((value) => (
                  <MenuItem key={value} value={value}>
                    Week {value}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>

            {memberPicks.isError && (
              <Alert severity="error">{errorMessage(memberPicks.error)}</Alert>
            )}
            {targetId === undefined ? (
              <Alert severity="info">Choose a member to see and correct their week.</Alert>
            ) : memberPicks.isPending ? (
              <Box display="flex" justifyContent="center" py={3}>
                <CircularProgress size={24} />
              </Box>
            ) : (
              <>
                <Stack spacing={1.5}>
                  {SLOTS.map((slot) => {
                    const pick = displayPick(slot);
                    return (
                      <SlotCard
                        key={slot}
                        slot={slot}
                        pick={pick}
                        game={
                          pick === undefined ? undefined : findGame(games, targetWeek, pick.teamId)
                        }
                        team={pick === undefined ? undefined : teamsByCode.get(pick.teamId)}
                        now={now}
                        canPick={games.length > 0}
                        bypassLock
                        changed={slot in staged}
                        onOpen={() => {
                          setOpenSlot(slot);
                        }}
                      />
                    );
                  })}
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  Week score: {effectiveScore.total} pts
                  {effectiveScore.trifecta > 0 &&
                    ` (includes Trifecta +${String(effectiveScore.trifecta)})`}
                  {changedCount > 0 && ' — with unsaved changes'}
                </Typography>
              </>
            )}

            {changedCount > 0 && (
              <Paper variant="outlined" sx={{ p: 1.5 }}>
                <Typography variant="subtitle2" mb={0.5}>
                  Pending changes
                </Typography>
                <Stack spacing={0.5}>
                  {stagedEntries.map(({ slot, teamId }) => (
                    <Stack key={slot} direction="row" alignItems="center" spacing={1}>
                      <Typography variant="body2" sx={{ fontWeight: 600, minWidth: 48 }}>
                        {SLOT_LABELS[slot]}
                      </Typography>
                      <Typography variant="body2" flexGrow={1}>
                        {savedBySlot.get(slot)?.teamId ?? 'Empty'} → {teamId ?? 'Cleared'}
                      </Typography>
                      <IconButton
                        size="small"
                        aria-label={`Undo ${SLOT_LABELS[slot]} change`}
                        onClick={() => {
                          unstage(slot);
                        }}
                      >
                        <UndoIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                  ))}
                </Stack>
              </Paper>
            )}

            <TextField
              label="Reason"
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
              }}
              required
              multiline
              minRows={2}
              slotProps={{ htmlInput: { maxLength: 500 } }}
              helperText="Required for the audit trail. Shared by every changed slot."
            />
            {error !== null && <Alert severity="error">{error}</Alert>}
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
              <Button
                type="submit"
                variant="contained"
                loading={submitting}
                disabled={targetId === undefined || changedCount === 0 || reason.trim().length < 3}
                fullWidth
              >
                Save{' '}
                {changedCount > 0
                  ? `${String(changedCount)} correction${changedCount === 1 ? '' : 's'}`
                  : 'corrections'}
              </Button>
              <Button
                variant="outlined"
                color="inherit"
                disabled={changedCount === 0 || submitting}
                onClick={() => {
                  setStaged({});
                }}
                fullWidth
              >
                Discard changes
              </Button>
            </Stack>
          </Stack>
        </Box>
      </Card>

      {openSlot !== undefined && (
        <TeamPickerDialog
          open
          slot={openSlot}
          week={targetWeek}
          games={games}
          odds={odds}
          seasonPicks={effectivePicks}
          now={now}
          teams={teamsByCode}
          currentTeamId={currentTeamId}
          ignoreLock
          onSelect={(teamId) => {
            stage(openSlot, teamId);
            setOpenSlot(undefined);
          }}
          onClear={() => {
            stage(openSlot, null);
            setOpenSlot(undefined);
          }}
          onClose={() => {
            setOpenSlot(undefined);
          }}
        />
      )}

      <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2 } }}>
        <Typography variant="h3" mb={1.5}>
          Correction history
        </Typography>
        <CorrectionHistory
          corrections={corrections}
          loading={correctionsLoading}
          error={correctionsError}
        />
      </Paper>
    </Stack>
  );
}
