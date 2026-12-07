import type {
  CorrectWeekResponse,
  Correction,
  CorrectionsResponse,
  MemberPicks,
} from '@gridiron/contracts';
import { toWireRejection } from '@gridiron/contracts';
import { validateWeek, type WeekPick } from '@gridiron/rules';
import { listCorrections, recordCorrection, type CorrectionRow } from '../data/corrections';
import { isCommissioner } from '../data/leagues';
import type { MemberRow, Membership } from '../data/leagues';
import {
  loadGames,
  loadMemberPicks,
  softDeletePick,
  upsertPick,
  type PickRow,
} from '../data/picks';
import type { SeasonRow } from '../data/seasons';
import type { Deps } from '../deps';
import { badRequest, forbidden, pickRejected } from '../http/errors';
import { toWireGame, toWirePicks, toWireWeekScore } from './board';
import { usageSlots } from './picks';

/**
 * Correct any member's week — up to all three slots in one act, the commissioner's
 * override.
 *
 * Rule 10 (a postponed game may be substituted) and every importer rejection or
 * conflict eventually lands here. What makes this different from `putPick`:
 *
 * - it acts on the *target* member's picks, not the caller's — the route has already
 *   established that the caller owns the league, and re-checks here so the domain
 *   function cannot be called without it;
 * - it ignores the kickoff lock, which is the entire point: corrections happen after
 *   games have started, been postponed, or been mis-transcribed;
 * - it enforces every *other* rule through the same engine as always, via
 *   `validateWeek` judging the **final state** of the week. A Win↔Place swap has no
 *   legal slot-by-slot path but a perfectly legal end state; a correction that breaks
 *   the season-reuse rule or takes both sides of one game is not a correction, it is
 *   a new mistake;
 * - every changed slot's write and its audit row go in one transaction. A pick
 *   changed with no record of why is worse than either half alone, and half a
 *   correction applied is worse still.
 *
 * Slots whose proposed value equals what they already hold are skipped: nothing
 * changes, so nothing is logged. A request that changes nothing is refused.
 */
export async function correctWeek(
  deps: Deps,
  actor: Membership,
  target: MemberRow,
  season: SeasonRow,
  week: number,
  picks: readonly WeekPick[],
  reason: string,
): Promise<CorrectWeekResponse> {
  if (!isCommissioner(actor)) throw forbidden('only the owner can do that');
  if (actor.archivedAt !== null) throw forbidden('this league is archived');

  const catalog = await deps.teams();
  const [weekGames, seasonPicks] = await Promise.all([
    loadGames(deps, season.id, week),
    loadMemberPicks(deps, target.id, season.id),
  ]);
  const now = deps.now();

  interface Change {
    readonly slot: WeekPick['slot'];
    readonly fromCode: string | null;
    readonly fromId: number | null;
    readonly toCode: string | null;
    readonly toId: number | null;
  }

  const changes: Change[] = [];
  for (const { slot, teamId } of picks) {
    const existing = seasonPicks.find((pick) => pick.week === week && pick.slot === slot);
    const fromCode = existing?.teamId ?? null;

    let toCode: string | null = null;
    let toId: number | null = null;
    if (teamId !== null) {
      const team = catalog.resolve(teamId);
      if (team === undefined) throw badRequest('unknown team', { teamId });
      toCode = team.code;
      toId = team.id;
    }
    if (toCode === fromCode) continue;

    changes.push({
      slot,
      fromCode,
      fromId: existing === undefined ? null : (catalog.resolve(existing.teamId)?.id ?? null),
      toCode,
      toId,
    });
  }
  if (changes.length === 0)
    throw badRequest('nothing to correct — every slot already holds that value');

  const result = validateWeek({
    seasonPicks,
    games: weekGames,
    week,
    picks,
    now,
    ignoreLock: true,
  });
  if (!result.ok) {
    throw pickRejected(result.rejections.map((entry) => toWireRejection(entry.rejection)));
  }

  const outcome = await deps.db.transaction(async (tx) => {
    let updated: PickRow[] = [...seasonPicks];
    const audits: { readonly id: number; readonly createdAt: Date }[] = [];

    for (const change of changes) {
      let saved: PickRow | null = null;
      if (change.toCode === null) {
        await softDeletePick(tx, target.id, season.id, week, change.slot, now);
      } else {
        saved = await upsertPick(
          tx,
          catalog,
          {
            memberId: target.id,
            seasonId: season.id,
            week,
            slot: change.slot,
            teamCode: change.toCode,
            source: 'correction',
          },
          now,
        );
      }
      updated = [
        ...updated.filter((pick) => !(pick.week === week && pick.slot === change.slot)),
        ...(saved === null ? [] : [saved]),
      ];

      audits.push(
        await recordCorrection(tx, {
          leagueId: actor.leagueId,
          actorMemberId: actor.memberId,
          targetMemberId: target.id,
          seasonId: season.id,
          week,
          slot: change.slot,
          fromTeamId: change.fromId,
          toTeamId: change.toId,
          reason,
        }),
      );
    }
    return { updated, audits };
  });

  const corrections: Correction[] = outcome.audits.map((audit, index) => {
    const change = changes[index];
    if (change === undefined) throw new Error('audit row without a change');
    return {
      id: audit.id,
      actorMemberId: actor.memberId,
      actorName: actor.displayName,
      targetMemberId: target.id,
      targetName: target.displayName,
      season: season.year,
      week,
      slot: change.slot,
      fromTeamId: change.fromCode,
      toTeamId: change.toCode,
      reason,
      createdAt: audit.createdAt.toISOString(),
    };
  });

  return {
    picks: toWirePicks(week, outcome.updated, weekGames, now),
    weekScore: toWireWeekScore(week, outcome.updated, weekGames),
    corrections,
  };
}

/**
 * A member's week as the owner sees it — everything the correction form needs to
 * offer the same picker the player gets.
 *
 * Owner-only and read-only. Besides the current picks, this carries the week's
 * games and the member's season-long slot usage, so the form can run the identical
 * client-side legality checks (`availableTeamsFor`) that the player's page runs.
 */
export async function getMemberPicks(
  deps: Deps,
  actor: Membership,
  target: MemberRow,
  season: SeasonRow,
  week: number,
): Promise<MemberPicks> {
  if (!isCommissioner(actor)) throw forbidden('only the owner can do that');

  const catalog = await deps.teams();
  const now = deps.now();
  const [weekGames, seasonPicks] = await Promise.all([
    loadGames(deps, season.id, week),
    loadMemberPicks(deps, target.id, season.id),
  ]);

  return {
    season: { id: season.id, year: season.year, weekCount: season.weekCount },
    week,
    now: now.toISOString(),
    games: weekGames.map((game) => toWireGame(game, now)),
    picks: toWirePicks(week, seasonPicks, weekGames, now),
    usage: usageSlots(seasonPicks, catalog),
  };
}

/** A season's correction log, newest first, wire-shaped. */
export async function listCorrectionLog(
  deps: Deps,
  leagueId: number,
  season: SeasonRow,
): Promise<CorrectionsResponse> {
  const rows = await listCorrections(deps, leagueId, season);
  return {
    season: { id: season.id, year: season.year, weekCount: season.weekCount },
    corrections: rows.map((row) => toWireCorrection(row, season.year)),
  };
}

function toWireCorrection(row: CorrectionRow, seasonYear: number): Correction {
  return {
    id: row.id,
    actorMemberId: row.actorMemberId,
    actorName: row.actorName,
    targetMemberId: row.targetMemberId,
    targetName: row.targetName,
    season: seasonYear,
    week: row.week,
    slot: row.slot,
    fromTeamId: row.fromTeamId,
    toTeamId: row.toTeamId,
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
  };
}
