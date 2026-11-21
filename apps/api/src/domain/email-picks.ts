import { SLOTS, SLOT_LABELS } from '@gridiron/rules';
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

  const [catalog, seasonPicks] = await Promise.all([
    deps.teams(),
    loadMemberPicks(deps, membership.memberId, season.id),
  ]);

  const bySlot = new Map(
    seasonPicks.filter((pick) => pick.week === week).map((pick) => [pick.slot, pick]),
  );

  const lines = SLOTS.map((slot) => {
    const pick = bySlot.get(slot);
    const teamName = pick === undefined ? undefined : catalog.resolve(pick.teamId)?.name;
    return `${SLOT_LABELS[slot]}:`.padEnd(8) + (teamName ?? '(not picked)');
  });

  const text = [
    'Hi,',
    '',
    `${membership.displayName} emailed their week ${String(week)} picks in ${membership.leagueName}:`,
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
