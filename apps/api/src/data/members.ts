import { leagueMembers, pickEmails, pickReminders, picks } from '@gridiron/schema';
import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import type { Deps } from '../deps';
import { conflict, notFound } from '../http/errors';

export interface ManagedMemberRow {
  readonly id: number;
  readonly displayName: string;
  readonly role: 'owner' | 'member';
  readonly userId: number | null;
  readonly joinedAt: Date;
  readonly removedAt: Date | null;
}

const managedMemberSelection = {
  id: leagueMembers.id,
  displayName: leagueMembers.displayName,
  role: leagueMembers.role,
  userId: leagueMembers.userId,
  joinedAt: leagueMembers.joinedAt,
  removedAt: leagueMembers.removedAt,
};

/** A specific member of a league, including removed roster slots. */
export async function requireManagedMember(
  deps: Deps,
  leagueId: number,
  memberId: number,
): Promise<ManagedMemberRow> {
  const rows = await deps.db
    .select(managedMemberSelection)
    .from(leagueMembers)
    .where(and(eq(leagueMembers.id, memberId), eq(leagueMembers.leagueId, leagueId)))
    .limit(1);

  const row = rows[0];
  if (row === undefined) throw notFound('member not found');
  return row;
}

/** All roster slots for the owner, including removed slots that may be restored. */
export function listManagedMembers(deps: Deps, leagueId: number): Promise<ManagedMemberRow[]> {
  return deps.db
    .select(managedMemberSelection)
    .from(leagueMembers)
    .where(eq(leagueMembers.leagueId, leagueId))
    .orderBy(sql`lower(${leagueMembers.displayName})`, leagueMembers.id);
}

export async function renameManagedMember(
  deps: Deps,
  leagueId: number,
  memberId: number,
  displayName: string,
): Promise<ManagedMemberRow> {
  const rows = await deps.db
    .update(leagueMembers)
    .set({ displayName })
    .where(and(eq(leagueMembers.id, memberId), eq(leagueMembers.leagueId, leagueId)))
    .returning(managedMemberSelection);
  const row = rows[0];
  if (row === undefined) throw notFound('member not found');
  return row;
}

export async function removeManagedMember(
  deps: Deps,
  leagueId: number,
  memberId: number,
  now: Date,
): Promise<ManagedMemberRow> {
  const rows = await deps.db
    .update(leagueMembers)
    .set({ removedAt: now, userId: null })
    .where(
      and(
        eq(leagueMembers.id, memberId),
        eq(leagueMembers.leagueId, leagueId),
        eq(leagueMembers.role, 'member'),
        isNull(leagueMembers.removedAt),
      ),
    )
    .returning(managedMemberSelection);
  const row = rows[0];
  if (row === undefined) throw conflict('member cannot be removed');
  return row;
}

export async function restoreManagedMember(
  deps: Deps,
  leagueId: number,
  memberId: number,
): Promise<ManagedMemberRow> {
  const rows = await deps.db
    .update(leagueMembers)
    .set({ removedAt: null, userId: null })
    .where(
      and(
        eq(leagueMembers.id, memberId),
        eq(leagueMembers.leagueId, leagueId),
        eq(leagueMembers.role, 'member'),
        sql`${leagueMembers.removedAt} is not null`,
      ),
    )
    .returning(managedMemberSelection);
  const row = rows[0];
  if (row === undefined) throw conflict('member cannot be restored');
  return row;
}

/** Transfer ownership while serialising on the current owner's row. */
export function transferOwnership(
  deps: Deps,
  leagueId: number,
  actorMemberId: number,
  targetMemberId: number,
): Promise<ManagedMemberRow> {
  return deps.db.transaction(async (tx) => {
    const demoted = await tx
      .update(leagueMembers)
      .set({ role: 'member' })
      .where(
        and(
          eq(leagueMembers.id, actorMemberId),
          eq(leagueMembers.leagueId, leagueId),
          eq(leagueMembers.role, 'owner'),
          isNull(leagueMembers.removedAt),
        ),
      )
      .returning({ id: leagueMembers.id });
    if (demoted.length === 0) throw conflict('ownership has changed; try again');

    const promoted = await tx
      .update(leagueMembers)
      .set({ role: 'owner' })
      .where(
        and(
          eq(leagueMembers.id, targetMemberId),
          eq(leagueMembers.leagueId, leagueId),
          eq(leagueMembers.role, 'member'),
          isNotNull(leagueMembers.userId),
          isNull(leagueMembers.removedAt),
        ),
      )
      .returning(managedMemberSelection);
    const row = promoted[0];
    if (row === undefined) throw conflict('member is not eligible for ownership');
    return row;
  });
}

export interface MergeResult {
  readonly member: ManagedMemberRow;
  readonly movedPicks: number;
  readonly discardedPicks: number;
}

/**
 * Attach an unclaimed placeholder's history to a claimed member.
 *
 * The claimed slot survives — its account link and role never move — but it takes
 * the placeholder's displayName, because the importer matches roster names against
 * the spreadsheet: keeping the sheet's spelling is what stops the next import from
 * recreating a duplicate placeholder.
 *
 * Collisions follow the importer's own policy: a pick the survivor already holds is
 * never overwritten. An incoming pick that clashes on (season, week, slot) or on
 * the season-reuse rule (season, slot, team) is soft-deleted instead of moved.
 * The placeholder row is marked removed, not deleted, so the correction log's
 * foreign keys keep pointing at a real row.
 */
export function mergeManagedMember(
  deps: Deps,
  leagueId: number,
  targetId: number,
  sourceId: number,
  now: Date,
): Promise<MergeResult> {
  return deps.db.transaction(async (tx) => {
    // Serialise concurrent roster edits on both rows before reading any picks.
    const locked = await tx
      .select(managedMemberSelection)
      .from(leagueMembers)
      .where(
        and(eq(leagueMembers.leagueId, leagueId), inArray(leagueMembers.id, [targetId, sourceId])),
      )
      .for('update');
    const target = locked.find((row) => row.id === targetId);
    const source = locked.find((row) => row.id === sourceId);
    if (
      target === undefined ||
      source === undefined ||
      target.userId === null ||
      source.userId !== null ||
      target.removedAt !== null ||
      source.removedAt !== null
    ) {
      throw conflict('the roster changed; try again');
    }

    const live = and(eq(picks.leagueMemberId, targetId), isNull(picks.deletedAt));
    const targetPicks = await tx
      .select({
        seasonId: picks.seasonId,
        week: picks.week,
        slot: picks.slot,
        teamId: picks.teamId,
      })
      .from(picks)
      .where(live);
    const heldSlots = new Set(
      targetPicks.map((pick) => `${String(pick.seasonId)}:${String(pick.week)}:${pick.slot}`),
    );
    const heldTeams = new Set(
      targetPicks.map((pick) => `${String(pick.seasonId)}:${pick.slot}:${String(pick.teamId)}`),
    );

    const sourcePicks = await tx
      .select({
        id: picks.id,
        seasonId: picks.seasonId,
        week: picks.week,
        slot: picks.slot,
        teamId: picks.teamId,
        deletedAt: picks.deletedAt,
      })
      .from(picks)
      .where(eq(picks.leagueMemberId, sourceId));

    const clashing = sourcePicks.filter(
      (pick) =>
        pick.deletedAt === null &&
        (heldSlots.has(`${String(pick.seasonId)}:${String(pick.week)}:${pick.slot}`) ||
          heldTeams.has(`${String(pick.seasonId)}:${pick.slot}:${String(pick.teamId)}`)),
    );
    if (clashing.length > 0) {
      await tx
        .update(picks)
        .set({ deletedAt: now, updatedAt: now })
        .where(
          inArray(
            picks.id,
            clashing.map((pick) => pick.id),
          ),
        );
    }
    await tx
      .update(picks)
      .set({ leagueMemberId: targetId })
      .where(eq(picks.leagueMemberId, sourceId));

    // Reminder/email dedup rows: the survivor's own row wins a clash; the rest move
    // so a merged member is never emailed twice for the same week.
    /* eslint-disable no-await-in-loop --
     * One transaction, one connection: these statements must run in order. */
    for (const table of [pickReminders, pickEmails]) {
      await tx.delete(table).where(
        and(
          eq(table.leagueMemberId, sourceId),
          sql`exists (
            select 1 from ${table} as kept
            where kept.league_member_id = ${targetId}
              and kept.season_id = ${table.seasonId}
              and kept.week = ${table.week}
          )`,
        ),
      );
      await tx
        .update(table)
        .set({ leagueMemberId: targetId })
        .where(eq(table.leagueMemberId, sourceId));
    }
    /* eslint-enable no-await-in-loop */

    const renamed = await tx
      .update(leagueMembers)
      .set({ displayName: source.displayName })
      .where(and(eq(leagueMembers.id, targetId), eq(leagueMembers.leagueId, leagueId)))
      .returning(managedMemberSelection);
    const survivor = renamed[0];
    if (survivor === undefined) throw conflict('the roster changed; try again');

    const removed = await tx
      .update(leagueMembers)
      .set({ removedAt: now })
      .where(
        and(
          eq(leagueMembers.id, sourceId),
          eq(leagueMembers.leagueId, leagueId),
          isNull(leagueMembers.userId),
          isNull(leagueMembers.removedAt),
        ),
      )
      .returning({ id: leagueMembers.id });
    if (removed.length === 0) throw conflict('the roster changed; try again');

    return {
      member: survivor,
      movedPicks: sourcePicks.filter((pick) => pick.deletedAt === null).length - clashing.length,
      discardedPicks: clashing.length,
    };
  });
}
