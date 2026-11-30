import { contactRequestSchema } from '@gridiron/contracts';
import { Hono } from 'hono';
import type { Deps } from '../deps';
import type { AppEnv } from '../http/context';
import { rateLimit, requireAuth } from '../http/middleware';
import { readJson } from '../http/validate';

const HOUR_MS = 3_600_000;

/**
 * A support message from a signed-in player, delivered to the operator's inbox.
 *
 * Identity comes from the session, never the body: the recipient, reply-to and the
 * sender's receipt all use the authenticated user's own address, so a player can't
 * put words in someone else's mouth or reroute the conversation.
 */
export function contactRoutes(deps: Deps) {
  const app = new Hono<AppEnv>();

  app.post(
    '/contact',
    requireAuth(deps),
    rateLimit(deps, { limit: 5, windowMs: HOUR_MS, key: 'contact' }),
    async (c) => {
      const user = c.get('user');
      const body = await readJson(c, contactRequestSchema);

      await deps.mailer.send({
        to: deps.config.contactTo,
        replyTo: user.email,
        cc: user.email,
        subject: `[Grid Iron Picks] ${body.subject}`,
        text: `From: ${user.displayName} <${user.email}>\n\n${body.message}`,
      });

      return c.body(null, 204);
    },
  );

  return app;
}
