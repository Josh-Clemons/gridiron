import { games } from '@gridiron/schema';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { possessive } from '../src/domain/email-picks';
import { ApiClient, createHarness, insertGames, type Harness, signUp } from './helpers';

let harness: Harness;

beforeAll(async () => {
  harness = await createHarness();
});

afterAll(async () => {
  await harness.close();
});

beforeEach(async () => {
  await harness.reset();
});

const SUNDAY_NOON = new Date('2026-09-13T17:00:00Z');

async function leagueWithOwnerAndGuest(): Promise<{
  owner: ApiClient;
  guest: ApiClient;
  leagueId: number;
}> {
  const owner = await signUp(harness.app, 'owner@example.com', 'Commissioner');
  const created = await owner.post<{ id: number; inviteCode: string }>('/leagues', {
    name: 'Grid Iron',
  });
  const guest = await signUp(harness.app, 'guest@example.com', 'Player');
  await guest.post('/leagues/join', { inviteCode: created.body.inviteCode });

  await insertGames(harness.db, 2026, 1, [
    { home: 'KC', away: 'DEN', kickoff: SUNDAY_NOON },
    { home: 'BUF', away: 'NYJ', kickoff: SUNDAY_NOON },
    { home: 'SF', away: 'SEA', kickoff: SUNDAY_NOON },
  ]);

  return { owner, guest, leagueId: created.body.id };
}

async function setCommissionerEmail(owner: ApiClient, leagueId: number): Promise<void> {
  const response = await owner.patch(`/leagues/${String(leagueId)}/admin/commissioner-email`, {
    email: 'mark@example.com',
  });
  expect(response.status).toBe(200);
}

async function completeWeekOnePicks(guest: ApiClient, leagueId: number): Promise<void> {
  await guest.put(`/leagues/${String(leagueId)}/picks/1/win`, { teamId: 'KC' });
  await guest.put(`/leagues/${String(leagueId)}/picks/1/place`, { teamId: 'BUF' });
  await guest.put(`/leagues/${String(leagueId)}/picks/1/show`, { teamId: 'SF' });
}

describe('emailing picks to the commissioner', () => {
  it("emails a member's picks to the commissioner with a copy to the member", async () => {
    const { owner, guest, leagueId } = await leagueWithOwnerAndGuest();
    await setCommissionerEmail(owner, leagueId);

    await completeWeekOnePicks(guest, leagueId);

    const response = await guest.post(`/leagues/${String(leagueId)}/email-picks`);
    expect(response.status).toBe(204);

    const message = harness.mailer.lastTo('mark@example.com');
    expect(message).toBeDefined();
    expect(message?.cc).toBe('guest@example.com');
    expect(message?.subject).toContain("Player's week 1 picks");
    expect(message?.text).toContain('5: KC');
    expect(message?.text).toContain('3: BUF');
    expect(message?.text).toContain('1: SF');
    expect(message?.text).toContain('guest@example.com');
  });

  it("uses a bare apostrophe for names ending in s — Clemons', not Clemons's", async () => {
    const { owner, leagueId } = await leagueWithOwnerAndGuest();
    await setCommissionerEmail(owner, leagueId);
    const created = await owner.get<{ inviteCode: string }>(`/leagues/${String(leagueId)}`);
    const clemons = await signUp(harness.app, 'clemons@example.com', 'Josh Clemons');
    await clemons.post('/leagues/join', { inviteCode: created.body.inviteCode });

    await clemons.put(`/leagues/${String(leagueId)}/picks/1/win`, { teamId: 'KC' });
    await clemons.put(`/leagues/${String(leagueId)}/picks/1/place`, { teamId: 'BUF' });
    await clemons.put(`/leagues/${String(leagueId)}/picks/1/show`, { teamId: 'SF' });
    expect((await clemons.post(`/leagues/${String(leagueId)}/email-picks`)).status).toBe(204);

    const message = harness.mailer.lastTo('mark@example.com');
    expect(message?.subject).toContain("Josh Clemons' week 1 picks");
    expect(message?.subject).not.toContain("Clemons's");
    expect(message?.text).toContain("Josh Clemons' Week 1 Picks:");
    // The regular name path is unchanged.
    expect(possessive('Player')).toBe("Player's");
  });

  it('rejects until all three picks are made', async () => {
    const { owner, guest, leagueId } = await leagueWithOwnerAndGuest();
    await setCommissionerEmail(owner, leagueId);
    await guest.put(`/leagues/${String(leagueId)}/picks/1/win`, { teamId: 'KC' });

    const response = await guest.post<{ error: { message: string } }>(
      `/leagues/${String(leagueId)}/email-picks`,
    );
    expect(response.status).toBe(409);
    expect(response.body.error.message).toContain('all three picks');
    expect(harness.mailer.lastTo('mark@example.com')).toBeUndefined();
  });

  it('rejects a duplicate send of unchanged picks', async () => {
    const { owner, guest, leagueId } = await leagueWithOwnerAndGuest();
    await setCommissionerEmail(owner, leagueId);
    await completeWeekOnePicks(guest, leagueId);

    expect((await guest.post(`/leagues/${String(leagueId)}/email-picks`)).status).toBe(204);
    const sentCount = harness.mailer.sent.length;

    const again = await guest.post<{ error: { message: string } }>(
      `/leagues/${String(leagueId)}/email-picks`,
    );
    expect(again.status).toBe(409);
    expect(again.body.error.message).toContain('already been sent');
    expect(harness.mailer.sent.length).toBe(sentCount);
  });

  it('allows a re-send after a pick changes, with the updated picks', async () => {
    const { owner, guest, leagueId } = await leagueWithOwnerAndGuest();
    await setCommissionerEmail(owner, leagueId);
    await completeWeekOnePicks(guest, leagueId);
    expect((await guest.post(`/leagues/${String(leagueId)}/email-picks`)).status).toBe(204);

    await guest.put(`/leagues/${String(leagueId)}/picks/1/show`, { teamId: 'SEA' });
    const resend = await guest.post(`/leagues/${String(leagueId)}/email-picks`);
    expect(resend.status).toBe(204);

    const message = harness.mailer.lastTo('mark@example.com');
    expect(message?.text).toContain('1: SEA');
    expect(message?.text).not.toContain('1: SF');

    // The re-send replaced the fingerprint: the new picks are now the sent ones.
    const again = await guest.post(`/leagues/${String(leagueId)}/email-picks`);
    expect(again.status).toBe(409);
  });

  it('rejects a past week', async () => {
    const { owner, guest, leagueId } = await leagueWithOwnerAndGuest();
    await setCommissionerEmail(owner, leagueId);
    // Finish every week-1 game (the only games so far) so week 2 is the live one.
    await harness.db.update(games).set({ status: 'final' });
    await insertGames(harness.db, 2026, 2, [
      { home: 'DAL', away: 'PHI', kickoff: new Date('2026-09-20T17:00:00Z') },
    ]);

    const response = await guest.post<{ error: { message: string } }>(
      `/leagues/${String(leagueId)}/email-picks?week=1`,
    );
    expect(response.status).toBe(409);
    expect(response.body.error.message).toContain('past weeks');
    expect(harness.mailer.lastTo('mark@example.com')).toBeUndefined();
  });

  it('the board tracks whether the current picks have been sent', async () => {
    const { owner, guest, leagueId } = await leagueWithOwnerAndGuest();
    await setCommissionerEmail(owner, leagueId);
    await completeWeekOnePicks(guest, leagueId);

    type BoardView = { openWeek: number; picksEmailed: boolean };
    const before = await guest.get<BoardView>(`/leagues/${String(leagueId)}/board`);
    expect(before.body.openWeek).toBe(1);
    expect(before.body.picksEmailed).toBe(false);

    await guest.post(`/leagues/${String(leagueId)}/email-picks`);
    const sent = await guest.get<BoardView>(`/leagues/${String(leagueId)}/board`);
    expect(sent.body.picksEmailed).toBe(true);

    await guest.put(`/leagues/${String(leagueId)}/picks/1/place`, { teamId: 'NYJ' });
    const edited = await guest.get<BoardView>(`/leagues/${String(leagueId)}/board`);
    expect(edited.body.picksEmailed).toBe(false);
  });

  it('rejects when no commissioner email has been set', async () => {
    const { guest, leagueId } = await leagueWithOwnerAndGuest();

    const response = await guest.post<{ error: { code: string } }>(
      `/leagues/${String(leagueId)}/email-picks`,
    );
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('conflict');
  });

  it('a non-member is told the league does not exist', async () => {
    const { leagueId } = await leagueWithOwnerAndGuest();
    const stranger = await signUp(harness.app, 'stranger@example.com', 'Stranger');

    const response = await stranger.post(`/leagues/${String(leagueId)}/email-picks`);
    expect(response.status).toBe(404);
  });
});

describe('the commissioner email setting', () => {
  it('only the owner may set it, and may clear it', async () => {
    const { owner, guest, leagueId } = await leagueWithOwnerAndGuest();

    const denied = await guest.patch<{ error: { code: string } }>(
      `/leagues/${String(leagueId)}/admin/commissioner-email`,
      { email: 'x@example.com' },
    );
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('forbidden');

    const set = await owner.patch<{
      commissionerEmail: string | null;
      hasCommissionerEmail: boolean;
    }>(`/leagues/${String(leagueId)}/admin/commissioner-email`, { email: 'Mark@Example.com' });
    expect(set.status).toBe(200);
    // The contract lower-cases it on the way in.
    expect(set.body.commissionerEmail).toBe('mark@example.com');
    expect(set.body.hasCommissionerEmail).toBe(true);

    const cleared = await owner.patch<{
      commissionerEmail: string | null;
      hasCommissionerEmail: boolean;
    }>(`/leagues/${String(leagueId)}/admin/commissioner-email`, { email: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.commissionerEmail).toBeNull();
    expect(cleared.body.hasCommissionerEmail).toBe(false);
  });

  it('reveals the presence of the address to members without revealing the address', async () => {
    const { owner, guest, leagueId } = await leagueWithOwnerAndGuest();
    await setCommissionerEmail(owner, leagueId);

    const ownerView = await owner.get<{
      hasCommissionerEmail: boolean;
      commissionerEmail: string | null;
    }>(`/leagues/${String(leagueId)}`);
    const memberView = await guest.get<{
      hasCommissionerEmail: boolean;
      commissionerEmail: string | null;
    }>(`/leagues/${String(leagueId)}`);

    expect(ownerView.body.commissionerEmail).toBe('mark@example.com');
    expect(memberView.body.commissionerEmail).toBeNull();
    expect(memberView.body.hasCommissionerEmail).toBe(true);
  });
});
