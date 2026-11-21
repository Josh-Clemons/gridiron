import { pickEmails } from '@gridiron/schema';
import { and, eq } from 'drizzle-orm';
import type { Deps } from '../deps';

/**
 * The last "email my picks" send for a member's week, or null if never sent.
 *
 * Only the fingerprint travels — "already sent" is decided by comparing it against
 * the week's current picks, so a changed pick re-enables sending with no extra state.
 */
export async function loadPickEmailFingerprint(
  deps: Deps,
  memberId: number,
  seasonId: number,
  week: number,
): Promise<string | null> {
  const rows = await deps.db
    .select({ fingerprint: pickEmails.fingerprint })
    .from(pickEmails)
    .where(
      and(
        eq(pickEmails.leagueMemberId, memberId),
        eq(pickEmails.seasonId, seasonId),
        eq(pickEmails.week, week),
      ),
    )
    .limit(1);
  return rows[0]?.fingerprint ?? null;
}

/**
 * Record a successful send, overwriting any earlier one for the same week.
 *
 * Upsert against the unique `(member, season, week)` index: a re-send after a pick
 * change replaces the fingerprint rather than racing a second row into existence.
 */
export async function recordPickEmail(
  deps: Deps,
  memberId: number,
  seasonId: number,
  week: number,
  fingerprint: string,
): Promise<void> {
  await deps.db
    .insert(pickEmails)
    .values({ leagueMemberId: memberId, seasonId, week, fingerprint, sentAt: deps.now() })
    .onConflictDoUpdate({
      target: [pickEmails.leagueMemberId, pickEmails.seasonId, pickEmails.week],
      set: { fingerprint, sentAt: deps.now() },
    });
}
