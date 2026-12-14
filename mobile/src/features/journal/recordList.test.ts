import { describe, expect, it } from '@jest/globals';

import { byMonth, clock, hours, totals, weekday, type RecordRow } from './recordList';

const at = (y: number, m: number, d: number, h = 9, min = 5) => new Date(y, m - 1, d, h, min).getTime();
const road = (started: number, distance: number, elapsed: number) =>
  ({ session_id: `r${started}`, started_utc_ms: started, distance_m: distance, elapsed_ms: elapsed, courseName: '미시령 옛길' }) as unknown as RecordRow;
const track = (started: number, elapsed: number) =>
  ({ session_id: `t${started}`, started_utc_ms: started, distance_m: 9999, elapsed_ms: elapsed, laps: [] }) as unknown as RecordRow;

describe('records list', () => {
  it('groups sorted rows by month, newest first', () => {
    const rows = [road(at(2026, 12, 14), 0, 0), road(at(2026, 12, 1), 0, 0), track(at(2026, 11, 30), 0), road(at(2025, 12, 31), 0, 0)];
    expect(byMonth(rows).map(section => [section.title, section.data.length])).toEqual([
      ['2026년 12월', 2], ['2026년 11월', 1], ['2025년 12월', 1],
    ]);
  });

  it('adds time for every row and distance for road journals only', () => {
    expect(totals([road(0, 5370, 1_872_000), track(1, 600_000), road(2, 630, 60_000)])).toEqual({ count: 3, meters: 6000, ms: 2_532_000 });
    expect(totals([])).toEqual({ count: 0, meters: 0, ms: 0 });
  });

  it('formats the clock, weekday and hour totals', () => {
    expect(clock(at(2026, 12, 15, 7, 5))).toBe('07:05');
    expect(weekday(at(2026, 12, 15))).toBe('화');
    expect(hours(2_532_000)).toBe('0:42');
    expect(hours(43_500_000)).toBe('12:05');
  });
});
