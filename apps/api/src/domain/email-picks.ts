import { SLOTS, SLOT_POINTS, type Slot } from '@gridiron/rules';
import type { Membership } from '../data/leagues';
import { loadPickEmailFingerprint, recordPickEmail } from '../data/pick-emails';
import { loadMemberPicks } from '../data/picks';
import { currentWeek, type SeasonRow } from '../data/seasons';
import type { Deps } from '../deps';
import { conflict } from '../http/errors';

/**
 * The canonical slot→team snapshot of a week's picks, e.g. `win:KC|place:BUF|show:DAL`.
 *
 * "Already sent" means this string equals the one stored at the last send — so any
 * pick change re-enables sending without invalidation bookkeeping. Slot order is
 * fixed by SLOTS, so the same three picks always produce the same string.
 */
export function picksFingerprint(
  weekPicks: readonly { readonly slot: Slot; readonly teamId: string }[],
): string {
  const bySlot = new Map(weekPicks.map((pick) => [pick.slot, pick.teamId]));
  return SLOTS.map((slot) => `${slot}:${bySlot.get(slot) ?? '-'}`).join('|');
}

/** Possessive form of a display name: "Josh's", but "Clemons'" for names ending in s. */
export function possessive(name: string): string {
  return name.toLowerCase().endsWith('s') ? `${name}'` : `${name}'s`;
}

/**
 * Email the caller's picks for a week to the league's commissioner, copying the
 * caller so they have a receipt that it actually went out.
 *
 * This is the generic "email my picks to the commissioner" action — nothing here
 * knows who the commissioner is, only the address the league's owner configured. The
 * picks are the caller's own (resolved from their membership), so there is no path by
 * which one member can email another member's picks anywhere.
 *
 * Guards, in order: an address must be set; the week must not be history; all three
 * picks must be made (a partial email would just need a correction later); and the
 * exact same picks must not have been sent already. Every guard is a conflict the
 * UI also enforces — the server is the backstop, not the only check.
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

  if (week < (await currentWeek(deps, season))) {
    throw conflict('past weeks cannot be emailed');
  }

  const seasonPicks = await loadMemberPicks(deps, membership.memberId, season.id);
  const weekPicks = seasonPicks.filter((pick) => pick.week === week);
  if (weekPicks.length < SLOTS.length) {
    throw conflict('make all three picks before emailing');
  }

  const fingerprint = picksFingerprint(weekPicks);
  const lastSent = await loadPickEmailFingerprint(deps, membership.memberId, season.id, week);
  if (lastSent === fingerprint) {
    throw conflict('these picks have already been sent — change a pick to send again');
  }

  const bySlot = new Map(weekPicks.map((pick) => [pick.slot, pick]));
  const lines = SLOTS.map((slot) => `${SLOT_POINTS[slot]}: ${bySlot.get(slot)?.teamId ?? '-'}`);

  const text = [
    `${possessive(membership.displayName)} Week ${String(week)} Picks:`,
    '',
    ...lines,
    '',
    `Reply to ${senderEmail} to reach them directly.`,
    '',
    '— Grid Iron Picks',
  ].join('\n');

  await deps.mailer.send({
    to: commissionerEmail,
    cc: senderEmail,
    subject: `Grid Iron Picks: ${possessive(membership.displayName)} week ${String(week)} picks`,
    text,
  });

  await recordPickEmail(deps, membership.memberId, season.id, week, fingerprint);
}
