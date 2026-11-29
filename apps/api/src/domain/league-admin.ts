import type { League, RegenerateInviteResponse } from '@gridiron/contracts';
import { countMembers, isCommissioner } from '../data/leagues';
import type { Membership } from '../data/leagues';
import {
  regenerateInviteCode,
  renameLeagueRow,
  setLeagueArchived,
  setLeagueDeleted,
  setLeagueCommissionerEmail,
  type LeagueAdminRow,
} from '../data/league-admin';
import type { Deps } from '../deps';
import { forbidden } from '../http/errors';

function assertOwner(actor: Membership): void {
  if (!isCommissioner(actor)) throw forbidden('only the owner can do that');
}

function toWireLeague(row: LeagueAdminRow, actor: Membership, memberCount: number): League {
  return {
    id: row.id,
    name: row.name,
    inviteCode: row.inviteCode,
    memberCount,
    memberId: actor.memberId,
    role: actor.role,
    createdAt: row.createdAt.toISOString(),
    archivedAt: row.archivedAt?.toISOString() ?? null,
    deletedAt: row.deletedAt?.toISOString() ?? null,
    // `assertOwner` has already run, so the caller is the owner (or an admin) and
    // may see the address; every other member gets null from the member-facing route.
    hasCommissionerEmail: row.commissionerEmail !== null,
    commissionerEmail: row.commissionerEmail,
  };
}

export async function renameLeague(deps: Deps, actor: Membership, name: string): Promise<League> {
  assertOwner(actor);
  const row = await renameLeagueRow(deps, actor.leagueId, name);
  return toWireLeague(row, actor, await countMembers(deps, actor.leagueId));
}

export async function regenerateLeagueInvite(
  deps: Deps,
  actor: Membership,
): Promise<RegenerateInviteResponse> {
  assertOwner(actor);
  const inviteCode = await regenerateInviteCode(deps, actor.leagueId);
  return { inviteCode };
}

export async function archiveLeague(deps: Deps, actor: Membership): Promise<League> {
  assertOwner(actor);
  const row = await setLeagueArchived(deps, actor.leagueId, true, deps.now());
  return toWireLeague(row, actor, await countMembers(deps, actor.leagueId));
}

export async function unarchiveLeague(deps: Deps, actor: Membership): Promise<League> {
  assertOwner(actor);
  const row = await setLeagueArchived(deps, actor.leagueId, false, deps.now());
  return toWireLeague(row, actor, await countMembers(deps, actor.leagueId));
}

/**
 * Soft-delete the league. It vanishes from every list and route for every member,
 * but nothing is destroyed — `restoreLeague` brings it all back.
 */
export async function deleteLeague(deps: Deps, actor: Membership): Promise<League> {
  assertOwner(actor);
  const row = await setLeagueDeleted(deps, actor.leagueId, true, deps.now());
  return toWireLeague(row, actor, await countMembers(deps, actor.leagueId));
}

/** Undo a soft delete. Leaves the archive flag alone; idempotent on a live league. */
export async function restoreLeague(deps: Deps, actor: Membership): Promise<League> {
  assertOwner(actor);
  const row = await setLeagueDeleted(deps, actor.leagueId, false, deps.now());
  return toWireLeague(row, actor, await countMembers(deps, actor.leagueId));
}

/** Set or clear the address members' pick submissions are emailed to. */
export async function setCommissionerEmail(
  deps: Deps,
  actor: Membership,
  email: string | null,
): Promise<League> {
  assertOwner(actor);
  const row = await setLeagueCommissionerEmail(deps, actor.leagueId, email);
  return toWireLeague(row, actor, await countMembers(deps, actor.leagueId));
}
