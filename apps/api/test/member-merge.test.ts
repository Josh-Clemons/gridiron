import { leagueMembers, picks, teams } from '@gridiron/schema';
import { desc, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ApiClient,
  createHarness,
  insertGames,
  seasonIdFor,
  type Harness,
  signUp,
} from './helpers';

let harness: Harness;

beforeAll(async () => {
  harness = await createHarness();
});

afterAll(async () => {
  await harness.close();
});

async function setup(): Promise<{
  owner: ApiClient;
  guest: ApiClient;
  leagueId: number;
  guestMemberId: number;
}> {
  const owner = await signUp(harness.app, 'owner@example.com', 'Commissioner');
  const created = await owner.post<{ id: number; inviteCode: string }>('/leagues', {
    name: 'Grid Iron',
  });
  const guest = await signUp(harness.app, 'guest@example.com', 'Player');
  await guest.post('/leagues/join', { inviteCode: created.body.inviteCode });

  const [member] = await harness.db
    .select({ id: leagueMembers.id })
    .from(leagueMembers)
    .where(eq(leagueMembers.leagueId, created.body.id))
    .orderBy(desc(leagueMembers.id));
  if (member === undefined) throw new Error('guest member was not created');

  await insertGames(harness.db, 2026, 1, [
    { home: 'KC', away: 'DEN', kickoff: new Date('2026-09-10T23:20:00Z') },
    { home: 'BUF', away: 'NYJ', kickoff: new Date('2026-09-13T17:00:00Z') },
    { home: 'DAL', away: 'PHI', kickoff: new Date('2026-09-13T17:00:00Z') },
  ]);

  return { owner, guest, leagueId: created.body.id, guestMemberId: member.id };
}

async function ownerMemberId(owner: ApiClient, leagueId: number): Promise<number> {
  return (await owner.get<{ memberId: number }>(`/leagues/${String(leagueId)}`)).body.memberId;
}

beforeEach(async () => {
  await harness.reset();
});
describe('merging an unclaimed placeholder into a claimed member', () => {
  async function addPlaceholder(leagueId: number, displayName: string): Promise<number> {
    const [row] = await harness.db
      .insert(leagueMembers)
      .values({ leagueId, displayName, userId: null })
      .returning({ id: leagueMembers.id });
    if (row === undefined) throw new Error('placeholder insert failed');
    return row.id;
  }

  async function teamId(code: string): Promise<number> {
    const [team] = await harness.db.select().from(teams).where(eq(teams.code, code)).limit(1);
    if (team === undefined) throw new Error(`no team ${code}`);
    return team.id;
  }

  async function addPick(
    memberId: number,
    seasonId: number,
    week: number,
    slot: 'win' | 'place' | 'show',
    code: string,
    source: 'app' | 'import',
  ): Promise<number> {
    const [row] = await harness.db
      .insert(picks)
      .values({
        leagueMemberId: memberId,
        seasonId,
        week,
        slot,
        teamId: await teamId(code),
        source,
      })
      .returning({ id: picks.id });
    if (row === undefined) throw new Error('pick insert failed');
    return row.id;
  }

  it('lets the commissioner claim their own imported history', async () => {
    const { owner, leagueId } = await setup();
    const selfId = await ownerMemberId(owner, leagueId);
    const placeholderId = await addPlaceholder(leagueId, 'Commissioner Full Name');
    const seasonId = await seasonIdFor(harness.db, 2026);
    await addPick(placeholderId, seasonId, 1, 'win', 'KC', 'import');
    await addPick(placeholderId, seasonId, 1, 'place', 'BUF', 'import');
    await addPick(placeholderId, seasonId, 2, 'win', 'DAL', 'import');

    const merged = await owner.post<{
      member: { id: number; displayName: string; role: string; claimed: boolean };
      movedPicks: number;
      discardedPicks: number;
    }>(`/leagues/${String(leagueId)}/admin/members/${String(selfId)}/merge`, {
      sourceMemberId: placeholderId,
    });
    expect(merged.status).toBe(200);
    expect(merged.body.member).toEqual(
      expect.objectContaining({
        id: selfId,
        displayName: 'Commissioner Full Name',
        role: 'owner',
        claimed: true,
      }),
    );
    expect(merged.body.movedPicks).toBe(3);
    expect(merged.body.discardedPicks).toBe(0);

    // The placeholder is removed, not deleted, and holds no picks any more.
    const [placeholder] = await harness.db
      .select()
      .from(leagueMembers)
      .where(eq(leagueMembers.id, placeholderId));
    expect(placeholder?.removedAt).not.toBeNull();
    expect(placeholder?.userId).toBeNull();
    const moved = await harness.db.select().from(picks).where(eq(picks.leagueMemberId, selfId));
    expect(moved).toHaveLength(3);
    expect(moved.every((pick) => pick.deletedAt === null)).toBe(true);
  });

  it("keeps the claimed member's pick when both hold the same slot or team", async () => {
    const { owner, leagueId } = await setup();
    const selfId = await ownerMemberId(owner, leagueId);
    const placeholderId = await addPlaceholder(leagueId, 'Commissioner Full Name');
    const seasonId = await seasonIdFor(harness.db, 2026);
    const ownPickId = await addPick(selfId, seasonId, 1, 'win', 'KC', 'app');
    // Same week+slot as the owner's pick: discarded.
    const slotClashId = await addPick(placeholderId, seasonId, 1, 'win', 'BUF', 'import');
    // Same season+slot+team as the owner's pick (rule 6): discarded.
    const teamClashId = await addPick(placeholderId, seasonId, 2, 'win', 'KC', 'import');
    // No clash: moves.
    await addPick(placeholderId, seasonId, 1, 'place', 'DAL', 'import');

    const merged = await owner.post<{ movedPicks: number; discardedPicks: number }>(
      `/leagues/${String(leagueId)}/admin/members/${String(selfId)}/merge`,
      { sourceMemberId: placeholderId },
    );
    expect(merged.status).toBe(200);
    expect(merged.body.movedPicks).toBe(1);
    expect(merged.body.discardedPicks).toBe(2);

    const [ownPick] = await harness.db.select().from(picks).where(eq(picks.id, ownPickId));
    expect(ownPick?.teamId).toBe(await teamId('KC'));
    expect(ownPick?.source).toBe('app');
    expect(ownPick?.deletedAt).toBeNull();
    const clashes = await harness.db
      .select()
      .from(picks)
      .where(inArray(picks.id, [slotClashId, teamClashId]));
    expect(clashes).toHaveLength(2);
    for (const clash of clashes) {
      expect(clash.deletedAt).not.toBeNull();
      expect(clash.leagueMemberId).toBe(selfId);
    }
  });

  it('refuses ineligible merges and non-owners', async () => {
    const { owner, guest, leagueId, guestMemberId } = await setup();
    const selfId = await ownerMemberId(owner, leagueId);
    const placeholderId = await addPlaceholder(leagueId, 'Unclaimed Player');
    const path = (memberId: number): string =>
      `/leagues/${String(leagueId)}/admin/members/${String(memberId)}/merge`;

    // A claimed member cannot be merged away.
    expect((await owner.post(path(selfId), { sourceMemberId: guestMemberId })).status).toBe(409);
    // The survivor must be claimed.
    const otherPlaceholderId = await addPlaceholder(leagueId, 'Another Placeholder');
    expect(
      (await owner.post(path(placeholderId), { sourceMemberId: otherPlaceholderId })).status,
    ).toBe(409);
    // Self-merge is a mistake, not an act.
    expect((await owner.post(path(selfId), { sourceMemberId: selfId })).status).toBe(409);
    // Regular members cannot merge anyone.
    expect((await guest.post(path(guestMemberId), { sourceMemberId: placeholderId })).status).toBe(
      403,
    );
    // A removed placeholder must be restored first.
    await owner.delete(`/leagues/${String(leagueId)}/admin/members/${String(placeholderId)}`);
    expect((await owner.post(path(selfId), { sourceMemberId: placeholderId })).status).toBe(409);
  });
});
