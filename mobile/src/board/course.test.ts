import { describe, expect, it } from '@jest/globals';

import {
  addPoint, cities, cityByKey, cleanNote, cleanTitle, courseLimits, draftProblems, longestRun, nearestCity, roundPoint, routeMeters, simplifyTrace,
} from './course';

const hangyeryeong = { lat: 38.10392, lon: 128.42361 };

describe('course draft', () => {
  it('rounds to five decimals, skips repeats, points outside Korea and a full course', () => {
    let points = addPoint([], { lat: 38.1039249, lon: 128.4236149 });
    expect(points).toEqual([{ lat: 38.10392, lon: 128.42361 }]);
    points = addPoint(points, { lat: 38.103921, lon: 128.423612 });
    expect(points).toHaveLength(1);
    expect(addPoint(points, { lat: 35.68, lon: 139.76 })).toHaveLength(1);
    const full = Array.from({ length: courseLimits.maxPoints }, (_, i) => ({ lat: 37 + i / 1000, lon: 128 }));
    expect(addPoint(full, { lat: 36, lon: 128 })).toHaveLength(courseLimits.maxPoints);
  });

  it('measures the route along its points', () => {
    // 0.01° of latitude is about 1.11 km.
    expect(routeMeters([{ lat: 37, lon: 128 }, { lat: 37.01, lon: 128 }, { lat: 37.02, lon: 128 }])).toBe(2224);
    expect(routeMeters([hangyeryeong])).toBe(0);
  });

  it('suggests the nearest city or county board', () => {
    expect(cities).toHaveLength(167);
    expect(nearestCity({ lat: 38.0697, lon: 128.1707 })?.key).toBe('강원 인제군');
    // Hangyeryeong is the 인제–양양 border; the nearest label wins, which is why the driver can change it.
    expect(['강원 인제군', '강원 양양군']).toContain(nearestCity(hangyeryeong)?.key);
    expect(nearestCity({ lat: 37.5665, lon: 126.978 })?.key).toBe('서울특별시');
    expect(nearestCity({ lat: 33.36, lon: 126.53 })?.sido).toBe('제주');
    expect(cityByKey.get('경남 고성군')?.lat).toBeLessThan(cityByKey.get('강원 고성군')!.lat);
  });

  it('names what blocks sending', () => {
    const points = [{ lat: 37, lon: 128 }, { lat: 37.01, lon: 128 }];
    expect(draftProblems({ city: '강원 인제군', title: '한계령 옛길', note: '', points })).toEqual([]);
    expect(draftProblems({ city: null, title: '한', note: 'x'.repeat(501), points: [points[0]] }))
      .toEqual(['city', 'title', 'note', 'points']);
    expect(draftProblems({ city: '없는 곳', title: '제목\u0007', note: '', points: [points[0], { lat: 37.0005, lon: 128 }] }))
      .toEqual(['city', 'title', 'short']);
    expect(draftProblems({ city: '서울특별시', title: '숨은\u200b글자', note: '방향\u202e표시', points }))
      .toEqual(['title', 'note']);
    expect(cleanTitle('  미시령   옛길 ')).toBe('미시령 옛길');
    expect(cleanNote(' 첫 줄  \r\n  둘째   줄 ')).toBe('첫 줄 \n 둘째 줄');
    expect(draftProblems({ city: '서울특별시', title: '전국 일주', note: '줄바꿈은\n괜찮아요',
      points: [{ lat: 33.5, lon: 126.5 }, { lat: 38.5, lon: 128.5 }] })).toEqual(['long']);
  });
});

describe('simplifyTrace', () => {
  it('keeps a short trace as it is, minus repeats and outside samples', () => {
    const trace = [hangyeryeong, hangyeryeong, { lat: Number.NaN, lon: 128 }, { lat: 10, lon: 10 }, { lat: 38.105, lon: 128.425 }];
    expect(simplifyTrace(trace)).toEqual([roundPoint(hangyeryeong), { lat: 38.105, lon: 128.425 }]);
  });

  it('cuts a long winding trace to the limit and keeps both ends and the bends', () => {
    // A zigzag of 1,000 samples: 10 bends of 100 samples, each bend 300 m to the side.
    const trace = Array.from({ length: 1000 }, (_, i) => {
      const phase = (i % 100) / 100;
      const side = Math.floor(i / 100) % 2 === 0 ? phase : 1 - phase;
      return { lat: 37.5 + i * 0.00002, lon: 128 + side * 0.0034 };
    });
    const simple = simplifyTrace(trace);
    expect(simple.length).toBeLessThanOrEqual(courseLimits.maxPoints);
    expect(simple.length).toBeGreaterThanOrEqual(11);
    expect(simple[0]).toEqual(roundPoint(trace[0]));
    expect(simple.at(-1)).toEqual(roundPoint(trace[999]));
    // The simplified course is not much shorter than the trace: the bends survived.
    expect(routeMeters(simple)).toBeGreaterThan(routeMeters(trace.map(roundPoint)) * 0.95);
  });
});

describe('longestRun', () => {
  const at = (i: number, epoch = 'a', tick = i * 1000) => ({ lat: 38 + i * 0.001, lon: 128, clock_epoch_id: epoch, tick_ms: tick });
  it('keeps one stretch whole', () => {
    const trace = [0, 1, 2, 3].map(i => at(i));
    expect(longestRun(trace, 5000)).toEqual({ run: trace, runs: 1 });
  });
  it('splits at a signal gap and at a new clock epoch, and keeps the longest stretch', () => {
    const before = [0, 1].map(i => at(i));
    const afterGap = [10, 11, 12, 13].map(i => at(i, 'a', 60_000 + i * 1000));
    const recovered = [20, 21].map(i => at(i, 'b', i * 1000));
    const { run, runs } = longestRun([...before, ...afterGap, ...recovered], 5000);
    expect(runs).toBe(3);
    expect(run).toEqual(afterGap);
  });
  it('gives nothing for an empty trace', () => {
    expect(longestRun([], 5000)).toEqual({ run: [], runs: 0 });
  });
});
