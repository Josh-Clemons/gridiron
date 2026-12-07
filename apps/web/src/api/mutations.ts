import {
  type AdminMemberResponse,
  adminMemberResponseSchema,
  type Board,
  correctWeekResponseSchema,
  deletePickResponseSchema,
  type League,
  leagueSchema,
  type MergeMemberResponse,
  mergeMemberResponseSchema,
  type PutPickResponse,
  putPickResponseSchema,
  regenerateInviteResponseSchema,
  type Slot,
  type Workbook,
  workbookSchema,
} from '@gridiron/contracts';
import { SLOT_LABELS, type WeekPick } from '@gridiron/rules';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../components/Toast';
import { reasonForWire } from '../lib/rejections';
import { ApiError, request, requestForm, requestVoid } from './client';
import { boardQuery, type SeasonArg } from './queries';

const adminMemberPath = (leagueId: number, memberId: number): string =>
  `/leagues/${String(leagueId)}/admin/members/${String(memberId)}`;

const adminPath = (leagueId: number, suffix: string): string =>
  `/leagues/${String(leagueId)}/admin${suffix}`;

export const renameLeague = (leagueId: number, name: string): Promise<League> =>
  request(adminPath(leagueId, '/settings'), {
    method: 'PATCH',
    body: { name },
    schema: leagueSchema,
  });

export const regenerateInvite = (leagueId: number): Promise<{ inviteCode: string }> =>
  request(adminPath(leagueId, '/invite'), {
    method: 'POST',
    schema: regenerateInviteResponseSchema,
  });

export const archiveLeague = (leagueId: number): Promise<League> =>
  request(adminPath(leagueId, '/archive'), { method: 'POST', schema: leagueSchema });

export const unarchiveLeague = (leagueId: number): Promise<League> =>
  request(adminPath(leagueId, '/unarchive'), { method: 'POST', schema: leagueSchema });

/** Soft delete — the league vanishes for everyone; recovery is an operator action. */
export const deleteLeague = (leagueId: number): Promise<League> =>
  request(adminPath(leagueId, ''), { method: 'DELETE', schema: leagueSchema });

export const setCommissionerEmail = (leagueId: number, email: string | null): Promise<League> =>
  request(adminPath(leagueId, '/commissioner-email'), {
    method: 'PATCH',
    body: { email },
    schema: leagueSchema,
  });

export const uploadWorkbook = (leagueId: number, file: File, season: number): Promise<Workbook> => {
  const form = new FormData();
  form.append('file', file);
  form.append('season', String(season));
  return requestForm(adminPath(leagueId, '/workbooks'), form, workbookSchema);
};

export const applyWorkbook = (leagueId: number, workbookId: number): Promise<Workbook> =>
  request(adminPath(leagueId, `/workbooks/${String(workbookId)}/apply`), {
    method: 'POST',
    schema: workbookSchema,
  });

export const renameMember = (
  leagueId: number,
  memberId: number,
  displayName: string,
): Promise<AdminMemberResponse> =>
  request(adminMemberPath(leagueId, memberId), {
    method: 'PATCH',
    body: { displayName },
    schema: adminMemberResponseSchema,
  });

export const removeMember = (leagueId: number, memberId: number): Promise<AdminMemberResponse> =>
  request(adminMemberPath(leagueId, memberId), {
    method: 'DELETE',
    schema: adminMemberResponseSchema,
  });

export const restoreMember = (leagueId: number, memberId: number): Promise<AdminMemberResponse> =>
  request(`${adminMemberPath(leagueId, memberId)}/restore`, {
    method: 'POST',
    schema: adminMemberResponseSchema,
  });

export const transferOwnership = (
  leagueId: number,
  memberId: number,
): Promise<AdminMemberResponse> =>
  request(`${adminMemberPath(leagueId, memberId)}/transfer-ownership`, {
    method: 'POST',
    schema: adminMemberResponseSchema,
  });

export const mergeMember = (
  leagueId: number,
  memberId: number,
  sourceMemberId: number,
): Promise<MergeMemberResponse> =>
  request(`${adminMemberPath(leagueId, memberId)}/merge`, {
    method: 'POST',
    body: { sourceMemberId },
    schema: mergeMemberResponseSchema,
  });

/** Correct a member's week — up to all three slots, atomically, with one reason. */
export const correctMemberWeek = (
  leagueId: number,
  memberId: number,
  season: SeasonArg,
  week: number,
  picks: readonly WeekPick[],
  reason: string,
) =>
  request(
    `${adminMemberPath(leagueId, memberId)}/picks/${String(week)}${
      season === undefined ? '' : `?season=${String(season)}`
    }`,
    {
      method: 'PUT',
      body: { picks, reason },
      schema: correctWeekResponseSchema,
    },
  );

/** Email the caller's picks for a week to the league's commissioner. */
export const emailPicksToCommissioner = (
  leagueId: number,
  season: SeasonArg,
  week: number,
): Promise<void> => {
  const search = [season === undefined ? null : `season=${String(season)}`, `week=${String(week)}`]
    .filter((part): part is string => part !== null)
    .join('&');
  return requestVoid(
    `/leagues/${String(leagueId)}/email-picks${search === '' ? '' : `?${search}`}`,
    { method: 'POST' },
  );
};

interface PickTarget {
  readonly slot: Slot;
  readonly teamId: string;
  /** Display name for the success toast — members think of their team by name, not code. */
  readonly teamName: string;
}

const pickPath = (leagueId: number, season: SeasonArg, week: number, slot: Slot): string =>
  `/leagues/${String(leagueId)}/picks/${String(week)}/${slot}${
    season === undefined ? '' : `?season=${String(season)}`
  }`;

/** Drop a slot's pick and put a new one in, keeping the board's slot order. */
function withPick(board: Board, slot: Slot, teamId: string): Board {
  const others = board.picks.filter((pick) => pick.slot !== slot);
  // A genuinely different pick means the emailed snapshot is stale — re-enable the
  // email button now rather than waiting for the settled refetch. Re-picking the
  // same team changes nothing, so the flag stays as it was.
  const changed = board.picks.find((pick) => pick.slot === slot)?.teamId !== teamId;
  return {
    ...board,
    picksEmailed: changed ? false : board.picksEmailed,
    picks: [
      ...others,
      {
        slot,
        week: board.week,
        teamId,
        source: 'app',
        // A pick that hasn't kicked off yet is worth nothing yet — the optimistic row
        // claims no points, so the score line can't flicker upward and back.
        outcome: 'pending',
        points: 0,
        locked: false,
        updatedAt: new Date().toISOString(),
      },
    ],
  };
}

const withoutPick = (board: Board, slot: Slot): Board => ({
  ...board,
  picksEmailed: board.picks.some((pick) => pick.slot === slot) ? false : board.picksEmailed,
  picks: board.picks.filter((pick) => pick.slot !== slot),
});

/**
 * Making and clearing picks, with no save button anywhere.
 *
 * The write is per slot and the cache is updated before the request leaves, so the
 * grid never shows a spinner for something that is almost always going to succeed —
 * the same rules engine has already agreed the pick is legal. If the server disagrees
 * anyway (a kickoff passed in the last second, most likely) the cache rolls back and
 * the server's own sentence is shown.
 *
 * There is deliberately no dirty state: nothing is ever "typed but unsaved", so
 * nothing can be lost by closing the tab.
 */
export function usePickMutations(leagueId: number, season: SeasonArg, week: number) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const boardKey = boardQuery(leagueId, season, week).queryKey;

  /** After any write, the derived views are stale — refetch, don't recompute. */
  const invalidateDerived = async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['board', leagueId] }),
      queryClient.invalidateQueries({ queryKey: ['usage', leagueId] }),
      queryClient.invalidateQueries({ queryKey: ['standings', leagueId] }),
    ]);
  };

  const report = (error: unknown): void => {
    if (error instanceof ApiError) {
      const rejection = error.rejections?.[0];
      toast.show(rejection === undefined ? error.message : reasonForWire(rejection), 'error');
      return;
    }
    toast.show('could not reach the server — your pick was not saved', 'error');
  };

  const setPick = useMutation({
    mutationFn: ({ slot, teamId }: PickTarget) =>
      request(pickPath(leagueId, season, week, slot), {
        method: 'PUT',
        body: { teamId },
        schema: putPickResponseSchema,
      }),
    onMutate: async ({ slot, teamId }: PickTarget) => {
      await queryClient.cancelQueries({ queryKey: boardKey });
      const previous = queryClient.getQueryData<Board>(boardKey);
      if (previous !== undefined) {
        queryClient.setQueryData<Board>(boardKey, withPick(previous, slot, teamId));
      }
      return { previous };
    },
    onError: (error, _variables, context) => {
      if (context?.previous !== undefined) queryClient.setQueryData(boardKey, context.previous);
      report(error);
    },
    onSuccess: (response: PutPickResponse, variables: PickTarget) => {
      // The server's row replaces the optimistic one — same pick, but with its real
      // source, lock state and timestamp, and the week score it computed alongside.
      queryClient.setQueryData<Board>(boardKey, (board) =>
        board === undefined
          ? board
          : {
              ...board,
              picks: [
                ...board.picks.filter((pick) => pick.slot !== response.pick.slot),
                response.pick,
              ],
              weekScore: response.weekScore,
            },
      );
      toast.show(`${variables.teamName} saved to ${SLOT_LABELS[variables.slot]}`, 'success');
    },
    onSettled: invalidateDerived,
  });

  const clearPick = useMutation({
    mutationFn: (slot: Slot) =>
      request(pickPath(leagueId, season, week, slot), {
        method: 'DELETE',
        schema: deletePickResponseSchema,
      }),
    onMutate: async (slot: Slot) => {
      await queryClient.cancelQueries({ queryKey: boardKey });
      const previous = queryClient.getQueryData<Board>(boardKey);
      if (previous !== undefined)
        queryClient.setQueryData<Board>(boardKey, withoutPick(previous, slot));
      return { previous };
    },
    onError: (error, _slot, context) => {
      if (context?.previous !== undefined) queryClient.setQueryData(boardKey, context.previous);
      report(error);
    },
    onSuccess: (response, slot: Slot) => {
      queryClient.setQueryData<Board>(boardKey, (board) =>
        board === undefined ? board : { ...board, weekScore: response.weekScore },
      );
      toast.show(`${SLOT_LABELS[slot]} pick cleared`);
    },
    onSettled: invalidateDerived,
  });

  return { setPick, clearPick };
}

export const sendContactMessage = (subject: string, message: string): Promise<void> =>
  requestVoid('/contact', { method: 'POST', body: { subject, message } });
