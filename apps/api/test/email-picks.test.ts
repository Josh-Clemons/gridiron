import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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

describe('emailing picks to the commissioner', () => {
  it("emails a member's picks to the commissioner with a copy to the member", async () => {
    const { owner, guest, leagueId } = await leagueWithOwnerAndGuest();
    await setCommissionerEmail(owner, leagueId);

    await guest.put(`/leagues/${String(leagueId)}/picks/1/win`, { teamId: 'KC' });
    await guest.put(`/leagues/${String(leagueId)}/picks/1/place`, { teamId: 'BUF' });
    await guest.put(`/leagues/${String(leagueId)}/picks/1/show`, { teamId: 'SF' });

    const response = await guest.post(`/leagues/${String(leagueId)}/email-picks`);
    expect(response.status).toBe(204);

    const message = harness.mailer.lastTo('mark@example.com');
    expect(message).toBeDefined();
    expect(message?.cc).toBe('guest@example.com');
    expect(message?.subject).toContain("Player's week 1 picks");
    expect(message?.text).toContain('Kansas City Chiefs');
    expect(message?.text).toContain('Buffalo Bills');
    expect(message?.text).toContain('San Francisco 49ers');
    expect(message?.text).toContain('guest@example.com');
  });

  it('marks slots that were never picked', async () => {
    const { owner, guest, leagueId } = await leagueWithOwnerAndGuest();
    await setCommissionerEmail(owner, leagueId);
    await guest.put(`/leagues/${String(leagueId)}/picks/1/win`, { teamId: 'KC' });

    await guest.post(`/leagues/${String(leagueId)}/email-picks`);

    const message = harness.mailer.lastTo('mark@example.com');
    expect(message?.text).toContain('Kansas City Chiefs');
    expect(message?.text).toContain('(not picked)');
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
