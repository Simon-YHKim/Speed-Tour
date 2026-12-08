import { passLight, sunLine, timeLeft } from './copy';
import type { SunState } from './index';

const clock = (ms: number) => new Date(ms).toISOString().slice(11, 16);
const at = (hhmm: string) => Date.parse(`2026-12-08T${hhmm}:00Z`);
const state = (phase: SunState['phase'], kind: NonNullable<SunState['next']>['kind'], next: string, sunset: string | null = null): SunState =>
  ({ phase, elevation: 0, next: { kind, at: at(next) }, sunset: sunset ? at(sunset) : null });

it('formats time left in whole minutes, rounding up', () => {
  expect(timeLeft(30_000)).toBe('1분');
  expect(timeLeft(23 * 60_000)).toBe('23분');
  expect(timeLeft(72 * 60_000 - 1)).toBe('1시간 12분');
  expect(timeLeft(120 * 60_000)).toBe('2시간');
});

it.each([
  [state('day', 'goldenStart', '16:24', '17:13'), '12:00', '16:24부터 노을빛, 일몰은 17:13이에요'],
  [state('eveningGolden', 'sunset', '17:13', '17:13'), '16:50', '지금 노을빛 시간이에요 · 일몰까지 23분'],
  [state('dusk', 'dark', '17:41'), '17:13', '해가 졌어요 · 어두워지기까지 28분'],
  [state('night', 'sunrise', '07:33'), '03:00', '밤이에요 · 일출은 07:33'],
  [state('dawn', 'sunrise', '07:33'), '07:19', '새벽이에요 · 일출까지 14분'],
  [state('morningGolden', 'goldenEnd', '08:12'), '07:50', '아침노을 시간이에요 · 08:12까지'],
])('writes one factual line per phase (%#)', (s, now, line) => {
  expect(sunLine(s, at(now), clock)).toBe(line);
});

it('says nothing when there is no next event', () => {
  expect(sunLine({ phase: 'day', elevation: 40, next: null, sunset: null }, 0, clock)).toBeNull();
});

it('maps the light to the four mountain-pass arts', () => {
  expect(['dawn', 'morningGolden', 'day', 'eveningGolden', 'dusk', 'night', null].map(p => passLight(p as never)))
    .toEqual(['dawn', 'dawn', 'day', 'sunset', 'sunset', 'night', 'sunset']);
});
