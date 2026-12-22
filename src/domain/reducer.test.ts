import { beforeEach, describe, expect, it } from 'vitest';
import { initialState } from './defaults';
import { currentPicker, laterCandidates, pickCandidates, waitingGames } from './queue';
import { reduce, type Action } from './reducer';
import { attendanceByNight, nightsAttended } from './stats';
import type { AppState } from './types';

let t = 1000;
const run = (s: AppState, ...actions: Action[]) => actions.reduce(reduce, s);

/** A running club night with players p1..pN checked in, in order. */
function clubNight(n: number, setup?: (s: AppState) => AppState): AppState {
  let s = initialState();
  if (setup) s = setup(s);
  s = run(s, { type: 'START_SESSION', id: 'night', at: t });
  for (let i = 1; i <= n; i++) {
    s = run(s, { type: 'ADD_MEMBER', id: `p${i}`, name: `Player ${i}`, at: t });
    s = run(s, { type: 'CHECK_IN', memberId: `p${i}`, at: t + i });
  }
  return s;
}

const doubles = (id: string, a: string[], b: string[], extra: Partial<Action> = {}): Action =>
  ({ type: 'CREATE_GAME', id, mode: 'doubles', teamA: a, teamB: b, at: ++t, ...extra }) as Action;

/** Front of queue picks the next three available players. */
function pickNext(s: AppState, id: string): AppState {
  const picker = currentPicker(s)!;
  const [a, b, c] = pickCandidates(s);
  return run(s, doubles(id, [picker, a], [b, c]));
}

beforeEach(() => {
  t = 1000;
});

describe('check-in and queue', () => {
  it('adds players to the back of the queue in arrival order', () => {
    const s = clubNight(5);
    expect(s.presence.queue).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
    expect(currentPicker(s)).toBe('p1');
  });

  it('needs a club night to check in', () => {
    let s = run(initialState(), { type: 'ADD_MEMBER', id: 'x', name: 'X', at: 1 });
    expect(() => run(s, { type: 'CHECK_IN', memberId: 'x', at: 2 })).toThrow(/Start the club night/);
    s = run(s, { type: 'START_SESSION', id: 'n', at: 3 }, { type: 'CHECK_IN', memberId: 'x', at: 4 });
    expect(s.presence.queue).toEqual(['x']);
  });

  it('rejects duplicate names', () => {
    const s = clubNight(1);
    expect(() => run(s, { type: 'ADD_MEMBER', id: 'dup', name: ' player  1 ', at: 1 })).toThrow(/already/);
  });

  it('skips resting players for picking but keeps their place', () => {
    let s = clubNight(10);
    s = run(s, { type: 'SET_RESTING', memberId: 'p1', resting: true });
    expect(currentPicker(s)).toBe('p2');
    expect(pickCandidates(s)).not.toContain('p1');
    s = run(s, { type: 'SET_RESTING', memberId: 'p1', resting: false });
    expect(currentPicker(s)).toBe('p1');
  });

  it('a player on a break moves nearer the front while others play', () => {
    let s = clubNight(10);
    s = run(s, { type: 'SET_RESTING', memberId: 'p6', resting: true });
    expect(s.presence.queue.indexOf('p6')).toBe(5);
    s = pickNext(s, 'g1'); // p1–p4 play
    s = run(s, { type: 'RECORD_RESULT', gameId: 'g1', winner: 'A', at: ++t });
    s = run(s, { type: 'SET_RESTING', memberId: 'p6', resting: false });
    // p1–p4 went to the back; p6 is now second.
    expect(s.presence.queue.indexOf('p6')).toBe(1);
  });

  it('will not check out a player who is in a game', () => {
    let s = clubNight(4);
    s = pickNext(s, 'g1');
    expect(() => run(s, { type: 'CHECK_OUT', memberId: 'p2', at: 1 })).toThrow(/in a game/);
  });

  it('imports a list, skipping names already present', () => {
    let s = clubNight(1);
    s = run(s, {
      type: 'IMPORT_MEMBERS',
      at: 5,
      members: [
        { id: 'a', name: 'Alice', skill: 4 },
        { id: 'b', name: 'player 1' },
        { id: 'c', name: '  ' },
        { id: 'd', name: 'Dev', skill: 9 },
      ],
    });
    expect(s.members.map((m) => m.name)).toEqual(['Player 1', 'Alice', 'Dev']);
    expect(s.members.find((m) => m.name === 'Dev')!.skill).toBeUndefined();
  });
});

describe('picking games', () => {
  it('treats the next 8 as a priority, not a rule, unless the limit is strict', () => {
    const s = clubNight(12);
    expect(laterCandidates(s)).toEqual(['p10', 'p11', 'p12']);
    expect(() => run(s, doubles('g', ['p1', 'p12'], ['p4', 'p5']))).not.toThrow();
  });

  it('only lets the front of the queue pick, from the next 8 when strict', () => {
    const s = clubNight(12, (x) => reduce(x, { type: 'UPDATE_SETTINGS', patch: { pickWindowStrict: true } }));
    expect(pickCandidates(s)).toEqual(['p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9']);
    expect(() => run(s, doubles('g', ['p2', 'p3'], ['p4', 'p5']))).toThrow(/front of the queue/);
    expect(() => run(s, doubles('g', ['p1', 'p10'], ['p4', 'p5']))).toThrow(/next 8/);
    expect(() => run(s, doubles('g', ['p1', 'p9'], ['p4', 'p5']))).not.toThrow();
  });

  it('allows anyone when the window is off, or with an override', () => {
    let s = clubNight(12);
    expect(() => run(s, doubles('g', ['p2', 'p11'], ['p12', 'p5'], { override: true }))).not.toThrow();
    s = run(s, { type: 'UPDATE_SETTINGS', patch: { pickWindowEnabled: false } });
    expect(() => run(s, doubles('g', ['p1', 'p12'], ['p11', 'p10']))).not.toThrow();
  });

  it('only allows singles once an admin has switched them on', () => {
    let s = clubNight(4);
    const singles = { type: 'CREATE_GAME', id: 's', mode: 'singles', teamA: ['p1'], teamB: ['p2'], at: ++t } as Action;
    expect(() => run(s, singles)).toThrow(/Singles games are switched off/);
    s = run(s, { type: 'UPDATE_SETTINGS', patch: { allowSingles: true } });
    expect(() => run(s, singles)).not.toThrow();
  });

  it('rejects the wrong number of players or duplicates', () => {
    const s = clubNight(6);
    expect(() => run(s, doubles('g', ['p1'], ['p2', 'p3']))).toThrow(/2 players on each side/);
    expect(() => run(s, doubles('g', ['p1', 'p2'], ['p2', 'p3']))).toThrow(/only be in the game once/);
  });

  it('fills courts, then holds games in Next up', () => {
    let s = clubNight(28);
    for (let i = 1; i <= 7; i++) s = pickNext(s, `g${i}`);
    expect(s.games.filter((g) => g.status === 'playing')).toHaveLength(6);
    expect(waitingGames(s).map((g) => g.id)).toEqual(['g7']);
    expect(s.presence.queue).toEqual([]);
  });
});

describe('pre-picking', () => {
  const fullCourts = (setup?: (s: AppState) => AppState) => {
    let s = clubNight(40, setup);
    for (let i = 1; i <= 6; i++) s = pickNext(s, `g${i}`);
    return s;
  };

  it('allows games to wait in Next up, up to the limit', () => {
    let s = fullCourts();
    for (let i = 7; i <= 9; i++) s = pickNext(s, `g${i}`);
    expect(waitingGames(s)).toHaveLength(3);
    expect(() => pickNext(s, 'g10')).toThrow(/Next up is full/);
  });

  it('only allows picking when a court is free if pre-picking is off', () => {
    const off = (x: AppState) => reduce(x, { type: 'UPDATE_SETTINGS', patch: { prePick: { enabled: false, maxWaiting: 3 } } });
    let s = fullCourts(off);
    expect(() => pickNext(s, 'g7')).toThrow(/Wait for a court/);
    s = run(s, { type: 'RECORD_RESULT', gameId: 'g1', winner: 'A', at: ++t });
    expect(() => pickNext(s, 'g7')).not.toThrow();
  });

  it('a pre-picked game goes onto the first court to free up', () => {
    let s = fullCourts();
    s = pickNext(s, 'g7');
    const court = s.games.find((g) => g.id === 'g4')!.courtId;
    s = run(s, { type: 'RECORD_RESULT', gameId: 'g4', winner: 'B', at: ++t });
    expect(s.games.find((g) => g.id === 'g7')).toMatchObject({ status: 'playing', courtId: court });
  });
});

describe('results', () => {
  it('sends players to the back and moves Next up onto the free court', () => {
    let s = clubNight(30);
    for (let i = 1; i <= 7; i++) s = pickNext(s, `g${i}`);
    expect(s.presence.queue).toEqual(['p29', 'p30']);
    const g1 = s.games.find((g) => g.id === 'g1')!;
    s = run(s, { type: 'RECORD_RESULT', gameId: 'g1', scoreA: 21, scoreB: 15, at: ++t });

    const done = s.games.find((g) => g.id === 'g1')!;
    expect(done).toMatchObject({ status: 'finished', winner: 'A', scoreA: 21, scoreB: 15 });
    // Winners first; the picker (teamA[0]) goes behind their partner.
    expect(s.presence.queue).toEqual(['p29', 'p30', g1.teamA[1], g1.teamA[0], ...g1.teamB]);
    const g7 = s.games.find((g) => g.id === 'g7')!;
    expect(g7).toMatchObject({ status: 'playing', courtId: g1.courtId });
  });

  it('winners rejoin first; a winning picker goes behind their partner', () => {
    let s = clubNight(4);
    s = run(s, doubles('g', ['p1', 'p2'], ['p3', 'p4'])); // p1 picked
    expect(s.games[0].pickedBy).toBe('p1');
    s = run(s, { type: 'RECORD_RESULT', gameId: 'g', winner: 'A', at: 1 });
    expect(s.presence.queue).toEqual(['p2', 'p1', 'p3', 'p4']);
  });

  it('when the picker loses, the winners go first and the picker is last of all', () => {
    let s = clubNight(4);
    s = run(s, doubles('g', ['p1', 'p2'], ['p3', 'p4']));
    s = run(s, { type: 'RECORD_RESULT', gameId: 'g', winner: 'B', at: 1 });
    expect(s.presence.queue).toEqual(['p3', 'p4', 'p2', 'p1']);
  });

  it('with no result recorded, the picker still goes behind their partner', () => {
    let s = clubNight(4, (x) => reduce(x, { type: 'UPDATE_SETTINGS', patch: { features: { results: false, points: false, ratings: false, stats: false } } }));
    s = run(s, doubles('g', ['p1', 'p2'], ['p3', 'p4']));
    s = run(s, { type: 'RECORD_RESULT', gameId: 'g', at: 1 });
    expect(s.presence.queue).toEqual(['p2', 'p1', 'p3', 'p4']);
  });

  it('pairs logged at the end still put the winning picker behind their partner', () => {
    let s = clubNight(4);
    s = run(s, doubles('g', ['p1', 'p2'], ['p3', 'p4'], { teamsPending: true } as Partial<Action>));
    s = run(s, { type: 'RECORD_RESULT', gameId: 'g', teamA: ['p4', 'p1'], teamB: ['p2', 'p3'], winner: 'A', at: 1 });
    expect(s.presence.queue).toEqual(['p4', 'p1', 'p2', 'p3']);
  });

  it('rejects invalid scores and accepts winner-only results', () => {
    let s = clubNight(4);
    s = pickNext(s, 'g');
    expect(() => run(s, { type: 'RECORD_RESULT', gameId: 'g', scoreA: 21, scoreB: 20, at: 1 })).toThrow();
    s = run(s, { type: 'RECORD_RESULT', gameId: 'g', winner: 'B', at: 1 });
    expect(s.games[0]).toMatchObject({ status: 'finished', winner: 'B' });
  });

  it('just frees the court when results are switched off', () => {
    let s = clubNight(4, (x) => reduce(x, { type: 'UPDATE_SETTINGS', patch: { features: { results: false, points: false, ratings: false, stats: false } } }));
    s = pickNext(s, 'g');
    s = run(s, { type: 'RECORD_RESULT', gameId: 'g', scoreA: 3, scoreB: 1, at: 1 });
    expect(s.games[0].status).toBe('finished');
    expect(s.games[0].winner).toBeUndefined();
    expect(s.games[0].scoreA).toBeUndefined();
  });

  it('cancelling puts players back at the front', () => {
    let s = clubNight(6);
    s = pickNext(s, 'g');
    s = run(s, { type: 'CANCEL_GAME', gameId: 'g', at: ++t });
    expect(s.presence.queue.slice(0, 4).sort()).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(s.presence.queue[0]).toBe('p1');
  });
});

describe('pairs decided on court', () => {
  const pendingGame = () => {
    let s = clubNight(4);
    s = run(s, doubles('g', ['p1', 'p2'], ['p3', 'p4'], { teamsPending: true } as Partial<Action>));
    return s;
  };

  it('needs the pairs before a result can be recorded', () => {
    const s = pendingGame();
    expect(s.games[0].teamsPending).toBe(true);
    expect(() => run(s, { type: 'RECORD_RESULT', gameId: 'g', winner: 'A', at: 1 })).toThrow(/who played together/);
  });

  it('logs the pairs with the winner', () => {
    let s = pendingGame();
    s = run(s, { type: 'RECORD_RESULT', gameId: 'g', teamA: ['p1', 'p4'], teamB: ['p2', 'p3'], winner: 'A', at: 1 });
    expect(s.games[0]).toMatchObject({ teamA: ['p1', 'p4'], teamB: ['p2', 'p3'], winner: 'A', status: 'finished' });
    expect(s.games[0].teamsPending).toBeUndefined();
  });

  it('rejects pairs that are not the players in the game', () => {
    const s = clubNight(6);
    const g = run(s, doubles('g', ['p1', 'p2'], ['p3', 'p4'], { teamsPending: true } as Partial<Action>));
    expect(() =>
      run(g, { type: 'RECORD_RESULT', gameId: 'g', teamA: ['p1', 'p5'], teamB: ['p3', 'p4'], winner: 'A', at: 1 }),
    ).toThrow(/players in this game/);
  });

  it('records points with the pairs', () => {
    let s = pendingGame();
    s = run(s, { type: 'RECORD_RESULT', gameId: 'g', teamA: ['p2', 'p3'], teamB: ['p1', 'p4'], scoreA: 22, scoreB: 20, at: 1 });
    expect(s.games[0]).toMatchObject({ winner: 'A', scoreA: 22, scoreB: 20 });
  });
});

describe('courts', () => {
  it('moves games off removed courts to the front of Next up', () => {
    let s = clubNight(28);
    for (let i = 1; i <= 7; i++) s = pickNext(s, `g${i}`);
    // Default hall is 3 rows × 2 columns; shrinking to 2 × 2 removes courts 5 and 6.
    s = run(s, { type: 'SET_COURT_LAYOUT', rows: 2, cols: 2, at: ++t });
    expect(s.courts).toHaveLength(4);
    expect(s.games.filter((g) => g.status === 'playing')).toHaveLength(4);
    expect(waitingGames(s).map((g) => g.id)).toEqual(['g5', 'g6', 'g7']);
  });

  it('disabling a court sends its game to Next up', () => {
    let s = clubNight(4);
    s = pickNext(s, 'g');
    const court = s.games[0].courtId!;
    s = run(s, { type: 'UPDATE_COURT', courtId: court, enabled: false, at: ++t });
    // Another court is free, so the game moves straight there.
    expect(s.games[0].status).toBe('playing');
    expect(s.games[0].courtId).not.toBe(court);
  });

  it('reorders the waiting list', () => {
    let s = clubNight(32);
    for (let i = 1; i <= 8; i++) s = pickNext(s, `g${i}`);
    s = run(s, { type: 'MOVE_WAITING', gameId: 'g8', direction: -1 });
    expect(waitingGames(s).map((g) => g.id)).toEqual(['g8', 'g7']);
  });
});

describe('layout editor', () => {
  it('starts as 3 rows of 2 courts, numbered in reading order', () => {
    const s = initialState();
    expect(s.courts.map((c) => `${c.name}@${c.row},${c.col}`)).toEqual([
      'Court 1@0,0', 'Court 2@0,1', 'Court 3@1,0', 'Court 4@1,1', 'Court 5@2,0', 'Court 6@2,1',
    ]);
  });

  it('grows the grid without adding courts, then adds one in a chosen space', () => {
    let s = run(initialState(), { type: 'SET_COURT_LAYOUT', rows: 3, cols: 3, at: 1 });
    expect(s.courts).toHaveLength(6);
    s = run(s, { type: 'ADD_COURT', row: 1, col: 2, at: 2 });
    expect(s.courts.find((c) => c.row === 1 && c.col === 2)!.name).toBe('Court 7');
    expect(() => run(s, { type: 'ADD_COURT', row: 1, col: 2, at: 3 })).toThrow(/already a court/);
  });

  it('renumbers courts in reading order', () => {
    let s = run(initialState(), { type: 'REMOVE_COURT', courtId: initialState().courts[0].id, at: 1 });
    s = run(s, { type: 'RENUMBER_COURTS' });
    expect(s.courts.map((c) => c.name)).toEqual(['Court 1', 'Court 2', 'Court 3', 'Court 4', 'Court 5']);
  });

  it('fills every space when asked', () => {
    const s = run(initialState(), { type: 'SET_COURT_LAYOUT', rows: 3, cols: 3, fill: true, at: 1 });
    expect(s.courts).toHaveLength(9);
    expect(new Set(s.courts.map((c) => c.id)).size).toBe(9);
  });

  it('moves a court, swapping with one already there', () => {
    let s = initialState();
    const c1 = s.courts[0].id;
    const c6 = s.courts[5].id;
    s = run(s, { type: 'MOVE_COURT', courtId: c1, row: 2, col: 1 });
    expect(s.courts.find((c) => c.id === c1)).toMatchObject({ row: 2, col: 1 });
    expect(s.courts.find((c) => c.id === c6)).toMatchObject({ row: 0, col: 0 });
  });

  describe('drag-and-drop placement', () => {
    const where = (s: AppState) => s.courts.map((c) => `${c.name}@${c.row},${c.col}`).join(' ');
    const id = (s: AppState, name: string) => s.courts.find((c) => c.name === name)!.id;

    it('grows a column when dropped past the right edge, and drops the column it left if empty', () => {
      // 3 rows x 2: moving Court 2 (top right) into a new third column keeps column 1 (Courts 4, 6 there).
      let s = run(initialState(), { type: 'PLACE_COURT', courtId: id(initialState(), 'Court 2'), row: 0, col: 2 });
      expect(s.settings.courtCols).toBe(3);
      expect(where(s)).toContain('Court 2@0,2');
    });

    it('removes a row left completely empty', () => {
      let s = initialState(); // rows: [1 2] [3 4] [5 6]
      s = run(s, { type: 'PLACE_COURT', courtId: id(s, 'Court 5'), row: 0, col: 2 });
      s = run(s, { type: 'PLACE_COURT', courtId: id(s, 'Court 6'), row: 1, col: 2 });
      // The bottom row is now empty and goes.
      expect(s.settings.courtRows).toBe(2);
      expect(s.settings.courtCols).toBe(3);
      expect(where(s)).toBe('Court 1@0,0 Court 2@0,1 Court 5@0,2 Court 3@1,0 Court 4@1,1 Court 6@1,2');
    });

    it('grows on the top or left by shifting the layout', () => {
      let s = initialState();
      s = run(s, { type: 'PLACE_COURT', courtId: id(s, 'Court 1'), row: 0, col: -1 });
      // A new left column holds Court 1; the old first column still has Courts 3 and 5.
      expect(s.settings.courtCols).toBe(3);
      expect(where(s)).toContain('Court 1@0,0');
      expect(where(s)).toContain('Court 3@1,1');
    });

    it('swaps with a court already in the space', () => {
      let s = initialState();
      s = run(s, { type: 'PLACE_COURT', courtId: id(s, 'Court 1'), row: 2, col: 1 });
      expect(where(s)).toContain('Court 1@2,1');
      expect(where(s)).toContain('Court 6@0,0');
      expect(s.settings.courtRows).toBe(3);
    });

    it('keeps a gap inside a row that still has courts', () => {
      let s = initialState();
      s = run(s, { type: 'REMOVE_COURT', courtId: id(s, 'Court 4'), at: 1 });
      expect(s.settings.courtRows).toBe(3);
      expect(s.settings.courtCols).toBe(2);
    });

    it('adding a court in the new column or row grows the hall', () => {
      let s = run(initialState(), { type: 'ADD_COURT', row: 1, col: 2, at: 1 });
      expect(s.settings.courtCols).toBe(3);
      expect(s.courts.find((c) => c.row === 1 && c.col === 2)!.name).toBe('Court 7');
      s = run(s, { type: 'ADD_COURT', row: 3, col: 0, at: 2 });
      expect(s.settings.courtRows).toBe(4);
      expect(() => run(s, { type: 'ADD_COURT', row: 0, col: 4, at: 3 })).toThrow(/outside/);
    });

    it('removing the last court in a row removes the row', () => {
      let s = initialState();
      s = run(s, { type: 'REMOVE_COURT', courtId: id(s, 'Court 5'), at: 1 });
      s = run(s, { type: 'REMOVE_COURT', courtId: id(s, 'Court 6'), at: 2 });
      expect(s.settings.courtRows).toBe(2);
    });
  });

  it('removing a court sends its game to Next up, and a new court reuses the free number', () => {
    let s = clubNight(24);
    for (let i = 1; i <= 6; i++) s = pickNext(s, `g${i}`);
    const c2 = s.courts[1];
    s = run(s, { type: 'REMOVE_COURT', courtId: c2.id, at: ++t });
    expect(waitingGames(s).map((g) => g.id)).toEqual(['g2']);
    s = run(s, { type: 'ADD_COURT', row: c2.row, col: c2.col, at: ++t });
    expect(s.courts.find((c) => c.row === c2.row && c.col === c2.col)!.name).toBe('Court 2');
    expect(s.games.find((g) => g.id === 'g2')!.status).toBe('playing');
  });
});

describe('attendance log', () => {
  it('records arrivals and departures, and closes visits when the night ends', () => {
    let s = clubNight(3);
    s = run(s, { type: 'CHECK_OUT', memberId: 'p2', at: 5000 });
    s = run(s, { type: 'CHECK_IN', memberId: 'p2', at: 6000 });
    s = run(s, { type: 'END_SESSION', at: 9000 });
    const p2 = s.attendance.filter((v) => v.memberId === 'p2');
    expect(p2).toEqual([
      { sessionId: 'night', memberId: 'p2', inAt: 1002, outAt: 5000 },
      { sessionId: 'night', memberId: 'p2', inAt: 6000, outAt: 9000 },
    ]);
    expect(nightsAttended(s).get('p2')).toBe(1);
    expect(attendanceByNight(s)[0].visits).toHaveLength(4);
  });
});

describe('team practice reservations', () => {
  it('takes a court out of rotation once its game ends', () => {
    let s = clubNight(28);
    for (let i = 1; i <= 7; i++) s = pickNext(s, `g${i}`); // 6 on court, g7 waiting
    const c = s.courts[2];
    s = run(s, { type: 'RESERVE_COURT', courtId: c.id, label: 'Team practice', at: ++t });
    expect(s.courts[2].reservation).toMatchObject({ label: 'Team practice', afterGame: 'g3' });
    // g3 keeps playing on it.
    expect(s.games.find((g) => g.id === 'g3')).toMatchObject({ status: 'playing', courtId: c.id });
    // When g3 ends, g7 does not go onto the reserved court.
    s = run(s, { type: 'RECORD_RESULT', gameId: 'g3', winner: 'A', at: ++t });
    expect(s.games.find((g) => g.id === 'g7')!.status).toBe('waiting');
    // Another court freeing up takes g7 instead.
    s = run(s, { type: 'RECORD_RESULT', gameId: 'g1', winner: 'A', at: ++t });
    expect(s.games.find((g) => g.id === 'g7')!.courtId).toBe(s.courts[0].id);
  });

  it('ends by itself once its time is up, and the court fills again', () => {
    let s = clubNight(28);
    for (let i = 1; i <= 7; i++) s = pickNext(s, `g${i}`);
    s = run(s, { type: 'RECORD_RESULT', gameId: 'g6', winner: 'A', at: 3000 }); // g7 takes Court 6
    s = run(s, { type: 'CANCEL_GAME', gameId: 'g7', at: 3500 }); // Court 6 now free
    s = pickNext(s, 'g8'); // goes onto Court 6
    s = run(s, { type: 'RECORD_RESULT', gameId: 'g8', winner: 'A', at: 3900 });
    s = run(s, { type: 'RESERVE_COURT', courtId: s.courts[5].id, label: 'Team', until: 5000, at: 4000 });
    s = pickNext(s, 'g9');
    expect(s.games.find((g) => g.id === 'g9')!.status).toBe('waiting');
    s = run(s, { type: 'RELEASE_COURT', at: 4500 });
    expect(s.courts[5].reservation).toBeDefined();
    s = run(s, { type: 'RELEASE_COURT', at: 5000 });
    expect(s.courts[5].reservation).toBeUndefined();
    expect(s.games.find((g) => g.id === 'g9')!.status).toBe('playing');
  });

  it('takes the named players out of the queue, and returns them when it ends', () => {
    let s = clubNight(10);
    s = run(s, { type: 'ADD_MEMBER', id: 'late', name: 'Late Arrival', at: 1 });
    s = run(s, { type: 'RESERVE_COURT', courtId: s.courts[0].id, label: 'Team', players: ['p2', 'p5', 'late'], until: 9000, at: 2000 });
    expect(s.presence.queue).not.toContain('p2');
    expect(s.presence.queue).not.toContain('late');
    expect('late' in s.presence.checkedInAt).toBe(true); // checked in by being named
    // Swap p5 out mid-practice: p5 goes to the back of the queue.
    s = run(s, { type: 'SET_RESERVATION_PLAYERS', courtId: s.courts[0].id, players: ['p2', 'late', 'p7'], at: 3000 });
    expect(s.presence.queue.at(-1)).toBe('p5');
    expect(s.presence.queue).not.toContain('p7');
    s = run(s, { type: 'RELEASE_COURT', at: 9000 });
    expect(s.presence.queue.slice(-3)).toEqual(['p2', 'late', 'p7']);
  });

  it('players booked while in a game finish it, then go to practice instead of the queue', () => {
    let s = clubNight(8);
    s = pickNext(s, 'g'); // p1–p4 on court 1
    s = run(s, { type: 'RESERVE_COURT', courtId: s.courts[3].id, label: 'Team', players: ['p1', 'p5'], at: 1 });
    expect(s.games[0].teamA).toContain('p1'); // still in their game
    s = run(s, { type: 'RECORD_RESULT', gameId: 'g', winner: 'A', at: 2 });
    expect(s.presence.queue).not.toContain('p1');
    expect(s.presence.queue.slice(-3)).toEqual(['p2', 'p3', 'p4']);
  });

  it('a booked player taken off the list mid-game rejoins the queue after the game', () => {
    let s = clubNight(8);
    s = pickNext(s, 'g');
    s = run(s, { type: 'RESERVE_COURT', courtId: s.courts[3].id, label: 'Team', players: ['p1'], at: 1 });
    s = run(s, { type: 'SET_RESERVATION_PLAYERS', courtId: s.courts[3].id, players: [], at: 2 });
    expect(s.presence.queue).not.toContain('p1'); // not while still on court
    s = run(s, { type: 'RECORD_RESULT', gameId: 'g', winner: 'A', at: 3 });
    expect(s.presence.queue).toContain('p1');
  });

  it('will not reserve a player who is already on another reserved court', () => {
    let s = clubNight(8);
    s = run(s, { type: 'RESERVE_COURT', courtId: s.courts[3].id, label: 'Team', players: ['p5'], at: 1 });
    expect(() => run(s, { type: 'RESERVE_COURT', courtId: s.courts[4].id, label: 'Team', players: ['p5'], at: 1 })).toThrow(/already on/);
  });

  it('can be released early', () => {
    let s = initialState();
    s = run(s, { type: 'RESERVE_COURT', courtId: s.courts[0].id, label: 'Team', at: 1 });
    s = run(s, { type: 'RELEASE_COURT', courtId: s.courts[0].id, at: 2 });
    expect(s.courts[0].reservation).toBeUndefined();
  });
});

describe('ending the night', () => {
  it('cancels unfinished games and clears attendance', () => {
    let s = clubNight(6);
    s = pickNext(s, 'g');
    s = run(s, { type: 'END_SESSION', at: ++t });
    expect(s.currentSessionId).toBeUndefined();
    expect(s.games[0].status).toBe('cancelled');
    expect(s.presence.queue).toEqual([]);
    expect(Object.keys(s.presence.checkedInAt)).toEqual([]);
  });
});

describe('auto-pick', () => {
  it('wants enough games to fill free courts, plus one in Next up with pre-picking on', async () => {
    const { autoPickWanted } = await import('./queue');
    let s = clubNight(30);
    expect(autoPickWanted(s, t)).toBe(0); // off
    s = run(s, { type: 'UPDATE_SETTINGS', patch: { autoPick: { method: 'balanced', from: t } } });
    expect(autoPickWanted(s, t)).toBe(7); // 6 free courts + 1 ready
    for (let i = 0; i < 7; i++) s = pickNext(s, `g${i}`);
    expect(autoPickWanted(s, t)).toBe(0);
    s = run(s, { type: 'UPDATE_SETTINGS', patch: { prePick: { enabled: false, maxWaiting: 3 } } });
    expect(autoPickWanted(s, t)).toBe(0); // already one waiting, nothing free
  });

  it('stops wanting games once its time is up, and only during a club night', async () => {
    const { autoPickActive } = await import('./queue');
    let s = clubNight(8);
    s = run(s, { type: 'UPDATE_SETTINGS', patch: { autoPick: { method: 'random', from: t, until: t + 60_000 } } });
    expect(autoPickActive(s, t + 1)).toBe(true);
    expect(autoPickActive(s, t + 60_000)).toBe(false);
    s = run(s, { type: 'END_SESSION', at: t + 2 });
    expect(autoPickActive(s, t + 3)).toBe(false);
    expect(() => run(s, { type: 'UPDATE_SETTINGS', patch: { autoPick: { method: 'random', from: t, until: t } } })).toThrow();
  });
});

describe('reserving a court mid-game', () => {
  it('lets the game finish, then holds the court; a timed reservation starts its clock then', () => {
    let s = clubNight(12);
    s = pickNext(s, 'g1'); // on Court 1
    const court = s.games.find((g) => g.id === 'g1')!.courtId!;
    s = run(s, { type: 'RESERVE_COURT', courtId: court, label: 'Team practice', until: t + 40 * 60_000, players: [], at: t });
    const g1 = () => s.games.find((g) => g.id === 'g1')!;
    expect(g1().status).toBe('playing');
    expect(g1().courtId).toBe(court);
    const res = () => s.courts.find((c) => c.id === court)!.reservation!;
    expect(res().afterGame).toBe('g1');
    // Fill the other 5 courts and put one game in Next up.
    for (let i = 2; i <= 3; i++) s = pickNext(s, `g${i}`);
    const reservedAt = t;
    t += 10 * 60_000;
    s = run(s, { type: 'RECORD_RESULT', gameId: 'g1', winner: 'A', at: t });
    // The court is not given to anyone else...
    expect(s.games.some((g) => g.status === 'playing' && g.courtId === court)).toBe(false);
    // ...and the 40 minutes start now, not when it was booked.
    expect(res().afterGame).toBeUndefined();
    expect(res().from).toBe(t);
    expect(res().until).toBe(reservedAt + 40 * 60_000 + 10 * 60_000);
  });
});
