import { describe, expect, it } from 'vitest';
import { initialState } from './defaults';
import { reduce } from './reducer';
import { attendanceCsv } from './stats';

describe('attendance CSV', () => {
  it('has one row per visit with arrival, leaving and minutes', () => {
    let s = reduce(initialState(), { type: 'START_SESSION', id: 'n', at: new Date(2026, 11, 21, 19, 0).getTime() });
    s = reduce(s, { type: 'ADD_MEMBER', id: 'a', name: 'Smith, Alice', at: 0 });
    s = reduce(s, { type: 'CHECK_IN', memberId: 'a', at: new Date(2026, 11, 21, 19, 5).getTime() });
    s = reduce(s, { type: 'CHECK_OUT', memberId: 'a', at: new Date(2026, 11, 21, 21, 35).getTime() });
    const lines = attendanceCsv(s).split('\r\n');
    expect(lines[0]).toBe('Date,Name,Type,Arrived,Left,Minutes');
    expect(lines[1]).toBe('2026-12-21,"Smith, Alice",Member,19:05,21:35,150');
  });

  it('leaves Left and Minutes blank for someone still here', () => {
    let s = reduce(initialState(), { type: 'START_SESSION', id: 'n', at: 0 });
    s = reduce(s, { type: 'ADD_MEMBER', id: 'a', name: 'Al', guest: true, at: 0 });
    s = reduce(s, { type: 'CHECK_IN', memberId: 'a', at: new Date(2026, 11, 21, 19, 5).getTime() });
    expect(attendanceCsv(s).split('\r\n')[1]).toBe('2026-12-21,Al,Guest,19:05,,');
  });
});
