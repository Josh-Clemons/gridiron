import { SLOTS, SLOT_POINTS } from '@gridiron/rules';
import type { Membership } from '../data/leagues';
import { loadMemberPicks } from '../data/picks';
import type { SeasonRow } from '../data/seasons';
import type { Deps } from '../deps';
import { conflict } from '../http/errors';

/**
 * Email the caller's picks for a week to the league's commissioner, copying the
 * caller so they have a receipt that it actually went out.
 *
 * This is the generic "email my picks to the commissioner" action — nothing here
 * knows who the commissioner is, only the address the league's owner configured. The
 * picks are the caller's own (resolved from their membership), so there is no path by
 * which one member can email another member's picks anywhere.
 */
export async function emailPicksToCommissioner(
  deps: Deps,
  membership: Membership,
  season: SeasonRow,
  week: number,
  senderEmail: string,
): Promise<void> {
  const commissionerEmail = membership.commissionerEmail;
  if (commissionerEmail === null) {
    throw conflict('the commissioner has not set an email address');
  }

  const seasonPicks = await loadMemberPicks(deps, membership.memberId, season.id);

  const bySlot = new Map(
    seasonPicks.filter((pick) => pick.week === week).map((pick) => [pick.slot, pick]),
  );

  const lines = SLOTS.map((slot) => {
    const pick = bySlot.get(slot);
    return `${SLOT_POINTS[slot]}: ${pick?.teamId ?? '(not picked)'}`;
  });

  const text = [
    `${membership.displayName}'s Week ${String(week)} Picks:`,
    '',
    ...lines,
    '',
    `Reply to ${senderEmail} to reach them directly.`,
    '',
    '— Gridiron',
  ].join('\n');

  await deps.mailer.send({
    to: commissionerEmail,
    cc: senderEmail,
    subject: `Gridiron: ${membership.displayName}'s week ${String(week)} picks`,
    text,
  });
}
