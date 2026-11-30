import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ApiClient, createHarness, type Harness, signUp } from './helpers';

let harness: Harness;

beforeAll(async () => {
  harness = await createHarness({ env: { CONTACT_TO: 'operator@example.com' } });
});

afterAll(async () => {
  await harness.close();
});

beforeEach(async () => {
  await harness.reset();
});

describe('contacting the operator', () => {
  it("delivers a signed-in player's message to the operator", async () => {
    const player = await signUp(harness.app, 'player@example.com', 'Player One');

    const response = await player.post('/contact', {
      subject: 'My picks look wrong',
      message: 'I picked KC but the standings show someone else.',
    });
    expect(response.status).toBe(204);

    const message = harness.mailer.lastTo('operator@example.com');
    expect(message).toBeDefined();
    expect(message?.replyTo).toBe('player@example.com');
    expect(message?.cc).toBe('player@example.com');
    expect(message?.subject).toBe('[Grid Iron Picks] My picks look wrong');
    expect(message?.text).toContain('Player One <player@example.com>');
    expect(message?.text).toContain('I picked KC but the standings show someone else.');
  });

  it('refuses an unauthenticated message', async () => {
    const anonymous = new ApiClient(harness.app);

    const response = await anonymous.post('/contact', {
      subject: 'Hello',
      message: 'Can you help?',
    });
    expect(response.status).toBe(401);
  });

  it('rejects a blank subject', async () => {
    const player = await signUp(harness.app, 'blank@example.com');

    const response = await player.post<{
      error: { fields?: Record<string, string> };
    }>('/contact', { subject: '   ', message: 'hello' });

    expect(response.status).toBe(400);
    expect(response.body.error.fields?.subject).toBeDefined();
  });
});
