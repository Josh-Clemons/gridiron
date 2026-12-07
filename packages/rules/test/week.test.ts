import { describe, expect, it } from 'vitest';
import { applyWeekPicks, validateWeek } from '../src/week';
import { BEFORE_ANY_KICKOFF, kickoffFor, makePick, weekGames } from './fixtures';

const games = [...weekGames(1), ...weekGames(2)];
const now = BEFORE_ANY_KICKOFF;

describe('applyWeekPicks', () => {
  it('replaces listed slots, clears nulls, and keeps untouched slots and weeks', () => {
    const season = [
      makePick(1, 'win', 'KC'),
      makePick(1, 'place', 'BUF'),
      makePick(1, 'show', 'SF'),
      makePick(2, 'win', 'DAL'),
    ];

    const result = applyWeekPicks(season, 1, [
      { slot: 'win', teamId: 'BAL' },
      { slot: 'place', teamId: null },
    ]);

    expect(result).toEqual(
      expect.arrayContaining([
        makePick(1, 'win', 'BAL'),
        makePick(1, 'show', 'SF'),
        makePick(2, 'win', 'DAL'),
      ]),
    );
    expect(result).toHaveLength(3);
  });

  it('fills an empty slot without disturbing the rest of the season', () => {
    const season = [makePick(2, 'win', 'DAL')];
    expect(applyWeekPicks(season, 1, [{ slot: 'show', teamId: 'SEA' }])).toEqual([
      makePick(2, 'win', 'DAL'),
      makePick(1, 'show', 'SEA'),
    ]);
  });
});

describe('validateWeek', () => {
  it('accepts a Win↔Place swap that no slot-by-slot write could perform', () => {
    const seasonPicks = [makePick(1, 'win', 'KC'), makePick(1, 'place', 'BUF')];
    const result = validateWeek({
      seasonPicks,
      games,
      week: 1,
      picks: [
        { slot: 'win', teamId: 'BUF' },
        { slot: 'place', teamId: 'KC' },
      ],
      now,
    });
    expect(result).toEqual({ ok: true });
  });

  it('rejects the same team in two proposed slots, attributed to both writes', () => {
    const result = validateWeek({
      seasonPicks: [],
      games,
      week: 1,
      picks: [
        { slot: 'win', teamId: 'KC' },
        { slot: 'place', teamId: 'KC' },
      ],
      now,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.rejections).toEqual([
      {
        slot: 'win',
        rejection: { code: 'duplicate_team_this_week', teamId: 'KC', otherSlot: 'place' },
      },
      {
        slot: 'place',
        rejection: { code: 'duplicate_team_this_week', teamId: 'KC', otherSlot: 'win' },
      },
    ]);
  });

  it('rejects both sides of one game across proposed slots', () => {
    const result = validateWeek({
      seasonPicks: [],
      games,
      week: 1,
      picks: [
        { slot: 'win', teamId: 'KC' },
        { slot: 'show', teamId: 'BAL' },
      ],
      now,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.rejections.map((entry) => entry.rejection.code)).toEqual([
      'same_game_as_other_pick',
      'same_game_as_other_pick',
    ]);
  });

  it('judges proposals against untouched slots of the same week', () => {
    const result = validateWeek({
      seasonPicks: [makePick(1, 'show', 'SF')],
      games,
      week: 1,
      picks: [{ slot: 'win', teamId: 'SEA' }],
      now,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.rejections[0]).toEqual({
      slot: 'win',
      rejection: {
        code: 'same_game_as_other_pick',
        teamId: 'SEA',
        otherSlot: 'show',
        otherTeamId: 'SF',
      },
    });
  });

  it('still enforces once-per-slot-per-season against other weeks', () => {
    const result = validateWeek({
      seasonPicks: [makePick(2, 'win', 'KC')],
      games,
      week: 1,
      picks: [{ slot: 'win', teamId: 'KC' }],
      now,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.rejections[0]).toEqual({
      slot: 'win',
      rejection: { code: 'slot_used_this_season', teamId: 'KC', slot: 'win', usedInWeek: 2 },
    });
  });

  it('lets a team move slots within the week even though it was used at the old slot', () => {
    // KC held Win in week 1; moving it to Place in the same week is not a reuse.
    const result = validateWeek({
      seasonPicks: [makePick(1, 'win', 'KC')],
      games,
      week: 1,
      picks: [
        { slot: 'win', teamId: null },
        { slot: 'place', teamId: 'KC' },
      ],
      now,
    });
    expect(result).toEqual({ ok: true });
  });

  it('requires a game in the target week and skips null (clearing) proposals', () => {
    const result = validateWeek({
      seasonPicks: [],
      games,
      week: 1,
      picks: [
        { slot: 'win', teamId: 'DAL' },
        { slot: 'place', teamId: null },
      ],
      now,
    });
    expect(result).toEqual({ ok: true });

    const missing = validateWeek({
      seasonPicks: [],
      games,
      week: 1,
      picks: [{ slot: 'win', teamId: 'MIA' }],
      now,
    });
    expect(missing.ok).toBe(false);
    if (missing.ok) return;
    expect(missing.rejections[0]?.rejection.code).toBe('team_not_playing');
  });

  it('enforces the kickoff lock unless ignoreLock is set', () => {
    const afterKickoff = kickoffFor(1, 8);
    const input = {
      seasonPicks: [],
      games,
      week: 1,
      picks: [{ slot: 'win' as const, teamId: 'KC' }],
      now: afterKickoff,
    };
    const locked = validateWeek(input);
    expect(locked.ok).toBe(false);
    if (locked.ok) return;
    expect(locked.rejections[0]?.rejection.code).toBe('game_locked');

    expect(validateWeek({ ...input, ignoreLock: true })).toEqual({ ok: true });
  });
});
