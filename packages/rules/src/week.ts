import { SLOTS } from './constants';
import type { Game, Pick, Slot, TeamId } from './types';
import { validatePick, type PickRejection } from './validate';

/**
 * A proposed final value for one slot of a week. `null` clears the slot.
 *
 * This is the unit of a whole-week edit: the commissioner stages all three slots and
 * saves them together, so the rules must judge the *end state*, not each write in
 * isolation. A Win↔Place swap is the canonical example — every intermediate state of
 * a slot-by-slot write is illegal, but the final state is perfectly fine.
 */
export interface WeekPick {
  readonly slot: Slot;
  readonly teamId: TeamId | null;
}

/** A rejection attributed to the proposed slot whose write would cause it. */
export interface WeekRejection {
  readonly slot: Slot;
  readonly rejection: PickRejection;
}

export type WeekValidationResult =
  { readonly ok: true } | { readonly ok: false; readonly rejections: readonly WeekRejection[] };

export interface ValidateWeekInput {
  /** Every pick the player already holds for the season, including the target week. */
  readonly seasonPicks: readonly Pick[];
  readonly games: readonly Game[];
  readonly week: number;
  /**
   * The proposed final values for the slots being written. Slots not listed keep
   * whatever they currently hold; listed slots replace (or clear) their old value.
   */
  readonly picks: readonly WeekPick[];
  readonly now: Date;
  /** Skip the kickoff check — the correction path's whole point. */
  readonly ignoreLock?: boolean;
}

/**
 * Overlay a week's proposed slot values onto a season's picks.
 *
 * The result is the season as it would stand after the write: the target week holds
 * exactly the proposed values (plus untouched slots), every other week is unchanged.
 * Both `validateWeek` and the correction UI use this, so the browser greys out teams
 * against the same end state the API will judge.
 */
export function applyWeekPicks(
  seasonPicks: readonly Pick[],
  week: number,
  picks: readonly WeekPick[],
): Pick[] {
  const proposed = new Map(picks.map((pick) => [pick.slot, pick.teamId]));
  const weekPicks: Pick[] = [];
  for (const slot of SLOTS) {
    const teamId = proposed.has(slot)
      ? (proposed.get(slot) ?? null)
      : (seasonPicks.find((pick) => pick.week === week && pick.slot === slot)?.teamId ?? null);
    if (teamId !== null) weekPicks.push({ week, slot, teamId });
  }
  return [...seasonPicks.filter((pick) => pick.week !== week), ...weekPicks];
}

/**
 * Validate a whole-week edit against every rule, judging the final state.
 *
 * Composes `validatePick` — no rule is re-implemented here. Each proposed non-null
 * slot is checked against the season *as it would stand after the edit*, so a swap
 * between two slots passes while a genuine duplicate or same-game conflict fails,
 * attributed to the slot whose write would cause it.
 */
export function validateWeek(input: ValidateWeekInput): WeekValidationResult {
  const { seasonPicks, games, week, picks, now, ignoreLock = false } = input;
  const effective = applyWeekPicks(seasonPicks, week, picks);

  const rejections: WeekRejection[] = [];
  for (const { slot, teamId } of picks) {
    if (teamId === null) continue;
    const result = validatePick({
      seasonPicks: effective,
      games,
      week,
      slot,
      teamId,
      now,
      ignoreLock,
    });
    if (!result.ok) {
      rejections.push(...result.rejections.map((rejection) => ({ slot, rejection })));
    }
  }

  return rejections.length > 0 ? { ok: false, rejections } : { ok: true };
}
