import { sunLine } from './copy';
import { CIVIL_DUSK, GOLDEN_HOUR, HORIZON, nextCrossing, solarElevation, sunState } from './index';

// Reference times from Wolfram|Alpha (queried 2026-12-08), minute precision.
const SEOUL = { lat: 37.5665, lon: 126.978 };
const MISIRYEONG_ENTRY = { lat: 38.21975, lon: 128.40774 };
const kst = (iso: string) => Date.parse(`${iso}+09:00`);
const minutes = (ms: number) => Math.abs(ms) / 60_000;

describe('solar events', () => {
  it('matches Seoul sunrise 07:33 and sunset 17:13 on 2026-12-08 within 2 minutes', () => {
    const sunrise = nextCrossing(SEOUL, kst('2026-12-08T00:00:00'), HORIZON, 'rising');
    const sunset = nextCrossing(SEOUL, kst('2026-12-08T00:00:00'), HORIZON, 'setting');
    expect(minutes(sunrise! - kst('2026-12-08T07:33:00'))).toBeLessThan(2);
    expect(minutes(sunset! - kst('2026-12-08T17:13:00'))).toBeLessThan(2);
  });

  it('matches Seoul sunrise 05:11 and sunset 19:56 on 2026-06-21 within 2 minutes', () => {
    const sunrise = nextCrossing(SEOUL, kst('2026-06-21T00:00:00'), HORIZON, 'rising');
    const sunset = nextCrossing(SEOUL, kst('2026-06-21T00:00:00'), HORIZON, 'setting');
    expect(minutes(sunrise! - kst('2026-06-21T05:11:00'))).toBeLessThan(2);
    expect(minutes(sunset! - kst('2026-06-21T19:56:00'))).toBeLessThan(2);
  });

  it('matches morning civil twilight 07:01 at the Misiryeong entry on 2026-12-08 within 2 minutes', () => {
    const dawn = nextCrossing(MISIRYEONG_ENTRY, kst('2026-12-08T00:00:00'), CIVIL_DUSK, 'rising');
    expect(minutes(dawn! - kst('2026-12-08T07:01:00'))).toBeLessThan(2);
  });

  it('puts the evening golden hour before sunset with the sun descending through 6°', () => {
    const start = nextCrossing(SEOUL, kst('2026-12-08T12:00:00'), GOLDEN_HOUR, 'setting')!;
    const sunset = nextCrossing(SEOUL, kst('2026-12-08T12:00:00'), HORIZON, 'setting')!;
    expect(start).toBeLessThan(sunset);
    expect(solarElevation(SEOUL, start)).toBeCloseTo(GOLDEN_HOUR, 1);
  });

  it('returns null when the sun never crosses the threshold in the search window', () => {
    // Midsummer near the North Pole: the sun stays above the horizon all day.
    expect(nextCrossing({ lat: 89, lon: 0 }, Date.parse('2026-06-21T00:00:00Z'), HORIZON, 'setting')).toBeNull();
  });
});

describe('high-latitude turn-arounds (Gemini Carbon review)', () => {
  it('ends a winter-noon golden phase at sunset when the sun never reaches 6° (Reykjavik)', () => {
    const now = Date.parse('2026-12-21T12:00:00Z');
    const state = sunState({ lat: 64.15, lon: -21.94 }, now);
    expect(state.phase).toBe('morningGolden');
    expect(state.next?.kind).toBe('sunset');
    expect(sunLine(state, now)).toContain('일몰까지');
  });

  it('ends a midsummer dusk at sunrise when it never gets dark (61.5° N)', () => {
    const state = sunState({ lat: 61.5, lon: 24 }, Date.parse('2026-06-21T21:30:00Z'));
    expect(state.phase).toBe('dusk');
    expect(state.next?.kind).toBe('sunrise');
  });

  it('finds a sunrise that grazes the horizon for under ten minutes, whatever minute the search starts (67.395° N)', () => {
    const day = Date.parse('2026-12-21T00:00:00Z');
    const hits = Array.from({ length: 10 }, (_, k) => nextCrossing({ lat: 67.395, lon: 0 }, day + k * 60_000, HORIZON, 'rising'));
    expect(hits.every(hit => hit !== null && Math.abs(hit - hits[0]!) < 60_000)).toBe(true);
  });

  it('leaves out a sunset that is a day away (65.8° N)', () => {
    const now = Date.parse('2026-06-24T15:00:00Z');
    const state = sunState({ lat: 65.8, lon: 0 }, now);
    expect(state.phase).toBe('day');
    expect(sunLine(state, now)).toMatch(/^\d\d:\d\d부터 노을빛이에요$/);
  });
});

describe('sunState', () => {
  it.each([
    ['2026-12-08T03:00:00', 'night', 'sunrise'],
    ['2026-12-08T07:15:00', 'dawn', 'sunrise'],
    ['2026-12-08T07:50:00', 'morningGolden', 'goldenEnd'],
    ['2026-12-08T12:00:00', 'day', 'goldenStart'],
    ['2026-12-08T16:50:00', 'eveningGolden', 'sunset'],
    ['2026-12-08T17:25:00', 'dusk', 'dark'],
    ['2026-12-08T21:00:00', 'night', 'sunrise'],
  ] as const)('at %s KST in Seoul it is %s and points to %s', (time, phase, next) => {
    const state = sunState(SEOUL, kst(time));
    expect(state.phase).toBe(phase);
    expect(state.next?.kind).toBe(next);
    expect(state.next!.at).toBeGreaterThan(kst(time));
  });

  it('gives today’s sunset alongside the golden-hour start during the day', () => {
    const state = sunState(SEOUL, kst('2026-12-08T12:00:00'));
    expect(minutes(state.sunset! - kst('2026-12-08T17:13:00'))).toBeLessThan(2);
    expect(state.next!.at).toBeLessThan(state.sunset!);
  });
});
