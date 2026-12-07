import { formatDuration, roundDriveTimes } from './duration';

it('formats the documented drive, hours, zero, and unavailable values', () => {
  const times = roundDriveTimes({ moving_ms: 1575000, stopped_ms: 240000, unknown_ms: 57000 });
  expect(Object.values(times).map(seconds => formatDuration(seconds * 1000))).toEqual([
    '31분 12초', '26분 15초', '4분', '57초',
  ]);
  expect(formatDuration(3723000)).toBe('1시간 2분 3초');
  expect(formatDuration(0)).toBe('0초');
  for (const value of [null, undefined, -1, NaN, Infinity]) expect(formatDuration(value)).toBe('—');
});

it.each([
  [499, 0, 0, [0, 0, 0, 0]],
  [500, 0, 0, [1, 1, 0, 0]],
  [501, 501, 501, [2, 1, 1, 0]],
  [499, 499, 499, [1, 1, 0, 0]],
  [1200, 2600, 3900, [8, 1, 3, 4]],
  [1501, 1700, 1500, [5, 2, 2, 1]],
])('preserves the rounded total with component inputs %d, %d, %d', (moving, stopped, unknown, expected) => {
  const times = roundDriveTimes({ moving_ms: moving, stopped_ms: stopped, unknown_ms: unknown });
  expect(Object.values(times)).toEqual(expected);
  expect(times.moving + times.stopped + times.unknown).toBe(times.elapsed);
  expect(times.elapsed).toBe(Math.round((moving + stopped + unknown) / 1000));
});
