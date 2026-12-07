import { z } from 'zod';
import { displayNameSchema, emailSchema } from './auth';
import {
  idSchema,
  instantSchema,
  seasonYearSchema,
  slotSchema,
  memberRoleSchema,
  teamCodeSchema,
  weekSchema,
} from './common';
import { gameSchema, pickSchema, seasonSchema, teamUsageSchema, weekScoreSchema } from './picks';
import { inviteCodeSchema, leagueNameSchema } from './leagues';

/**
 * Commissioner tools — Phase 7.
 *
 * These contracts are deliberately separate from `picks.ts`: a correction is a
 * different act from a pick. The player writes their own slots; the owner writes
 * anyone's, after kickoff if need be, and every act is logged with a reason. The
 * schemas here describe that act.
 */

/**
 * Correcting any member's week — up to all three slots in one act.
 *
 * The listed slots carry their *final* values (`null` clears); unlisted slots are
 * untouched. Validation judges the end state, so a Win↔Place swap — impossible as a
 * sequence of single-slot writes — is just an ordinary correction.
 */
export const correctWeekRequestSchema = z.object({
  picks: z
    .array(z.object({ slot: slotSchema, teamId: teamCodeSchema.nullable() }))
    .min(1)
    .max(3)
    .refine((picks) => new Set(picks.map((pick) => pick.slot)).size === picks.length, {
      message: 'each slot may appear at most once',
    }),
  /** Why. Required and never edited after; the audit trail is the point of the feature. */
  reason: z.string().trim().min(3).max(500),
});

/** One row of the correction log, as the owner reads it. */
export const correctionSchema = z.object({
  id: idSchema,
  actorMemberId: idSchema,
  actorName: displayNameSchema,
  targetMemberId: idSchema,
  targetName: displayNameSchema,
  /** The season year the correction belongs to. */
  season: seasonYearSchema,
  week: weekSchema,
  slot: slotSchema,
  /** The team the slot held before, `null` when it was empty. */
  fromTeamId: teamCodeSchema.nullable(),
  /** The team written, `null` when the correction cleared the slot. */
  toTeamId: teamCodeSchema.nullable(),
  reason: z.string().min(1),
  createdAt: instantSchema,
});

/** The result of a whole-week correction. */
export const correctWeekResponseSchema = z.object({
  /** The member's picks for the week after the correction, as the board would show them. */
  picks: z.array(pickSchema),
  /** The corrected member's week score, so the caller need not refetch a board. */
  weekScore: weekScoreSchema,
  /** One audit row per changed slot, all sharing the request's reason. */
  corrections: z.array(correctionSchema).min(1),
});

/** The correction log for a season, newest first. */
export const correctionsResponseSchema = z.object({
  season: seasonSchema,
  corrections: z.array(correctionSchema),
});

/**
 * A member's week as the owner sees it — everything the correction form needs to
 * offer the same picker the player gets.
 *
 * The games let the form list every team playing that week; the season-long usage
 * lets it enforce once-per-slot-per-season (rule 6) client-side, exactly as `/usage`
 * does for the player's own page. `now` anchors lock display to the server clock.
 */
export const memberPicksResponseSchema = z.object({
  season: seasonSchema,
  week: weekSchema,
  now: instantSchema,
  games: z.array(gameSchema),
  picks: z.array(pickSchema),
  /** The member's used teams per slot for the whole season, oldest week first. */
  usage: teamUsageSchema.shape.slots,
});

/** The owner-facing view of one active or removed roster slot. */
export const adminMemberSchema = z.object({
  id: idSchema,
  displayName: displayNameSchema,
  role: memberRoleSchema,
  claimed: z.boolean(),
  isSelf: z.boolean(),
  joinedAt: instantSchema,
  removedAt: instantSchema.nullable(),
});

/** All roster slots, including removed slots that can be restored. */
export const adminMembersResponseSchema = z.object({
  members: z.array(adminMemberSchema),
});

/** Rename a league-local roster label. */
export const renameMemberRequestSchema = z.object({
  displayName: displayNameSchema,
});

/** The result of a member-management action. */
export const adminMemberResponseSchema = z.object({
  member: adminMemberSchema,
});

/**
 * Merge an unclaimed placeholder into a claimed member.
 *
 * This is the commissioner's claim path: a player who created the league (or joined
 * as new) before their spreadsheet history was imported ends up with two roster
 * slots. Merging hands the placeholder's picks to the claimed slot and takes the
 * spreadsheet spelling of the name, so future imports keep matching by name.
 */
export const mergeMemberRequestSchema = z.object({
  /** The unclaimed placeholder whose history is being attached. */
  sourceMemberId: idSchema,
});

/** The result of a merge: the surviving claimed member, plus what happened to the picks. */
export const mergeMemberResponseSchema = z.object({
  member: adminMemberSchema,
  /** Live picks handed over to the surviving member. */
  movedPicks: z.number().int().min(0),
  /** Incoming picks soft-deleted because the survivor already held that slot or team. */
  discardedPicks: z.number().int().min(0),
});

/** Rename the league — the "settings" surface for now, grown as needed. */
export const updateLeagueSettingsRequestSchema = z.object({
  name: leagueNameSchema,
});

/** A freshly allocated invite code; the old one stops working immediately. */
export const regenerateInviteResponseSchema = z.object({
  inviteCode: inviteCodeSchema,
});

/**
 * Set (or clear) where members' pick submissions are emailed.
 *
 * `null` clears it, which turns the pick page's button off. Only the owner or a
 * platform admin may set it — a member must never choose where another member's
 * picks go.
 */
export const setCommissionerEmailRequestSchema = z.object({
  email: emailSchema.nullable(),
});

export type CorrectWeekRequest = z.infer<typeof correctWeekRequestSchema>;
export type Correction = z.infer<typeof correctionSchema>;
export type CorrectWeekResponse = z.infer<typeof correctWeekResponseSchema>;
export type CorrectionsResponse = z.infer<typeof correctionsResponseSchema>;
export type MemberPicks = z.infer<typeof memberPicksResponseSchema>;
export type AdminMember = z.infer<typeof adminMemberSchema>;
export type AdminMembersResponse = z.infer<typeof adminMembersResponseSchema>;
export type RenameMemberRequest = z.infer<typeof renameMemberRequestSchema>;
export type AdminMemberResponse = z.infer<typeof adminMemberResponseSchema>;
export type MergeMemberRequest = z.infer<typeof mergeMemberRequestSchema>;
export type MergeMemberResponse = z.infer<typeof mergeMemberResponseSchema>;
export type UpdateLeagueSettingsRequest = z.infer<typeof updateLeagueSettingsRequestSchema>;
export type RegenerateInviteResponse = z.infer<typeof regenerateInviteResponseSchema>;
export type SetCommissionerEmailRequest = z.infer<typeof setCommissionerEmailRequestSchema>;
