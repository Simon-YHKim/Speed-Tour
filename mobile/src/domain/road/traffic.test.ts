import { getCourseRoad } from '@/data/road';

import { courseTraffic } from './traffic';

const road = {
  coverage: 0.9,
  links: [
    { from: 0, to: 0.5, maxKmh: 60, linkId: 'a' },
    { from: 0.5, to: 0.9, maxKmh: 80, linkId: 'b' },
  ],
};
const reading = (linkId: string, speedKmh: number, createdAt = '20261208103000') => ({ linkId, speedKmh, createdAt });

describe('course traffic', () => {
  it('averages the course links by length and ignores other roads in the box', () => {
    const traffic = courseTraffic(road, [reading('a', 60), reading('b', 40, '20261208103500'), reading('other', 5)])!;
    expect(traffic.avgKmh).toBeCloseTo((60 * 0.5 + 40 * 0.4) / 0.9);
    expect(traffic.readLinks).toBe(2);
    expect(traffic.courseLinks).toBe(2);
    expect(traffic.covered).toBeCloseTo(0.9);
    expect(traffic.createdAt).toBe('20261208103500');
  });

  it('counts a link split into two runs once', () => {
    const split = { coverage: 0.98, links: [...road.links, { from: 0.92, to: 1, maxKmh: 80, linkId: 'b' }] };
    const traffic = courseTraffic(split, [reading('a', 60), reading('b', 40)])!;
    expect(traffic.courseLinks).toBe(2);
    expect(traffic.readLinks).toBe(2);
    expect(traffic.covered).toBeCloseTo(0.98);
  });

  it('compares speed with each link limit', () => {
    expect(courseTraffic(road, [reading('a', 58), reading('b', 75)])!.level).toBe('smooth');
    expect(courseTraffic(road, [reading('a', 40), reading('b', 55)])!.level).toBe('slow');
    expect(courseTraffic(road, [reading('a', 15), reading('b', 20)])!.level).toBe('jam');
  });

  it('has no level when the matched links carry no limit', () => {
    const noLimits = { coverage: 0.9, links: road.links.map(link => ({ ...link, maxKmh: null })) };
    expect(courseTraffic(noLimits, [reading('a', 50)])!.level).toBeNull();
  });

  it('says nothing when too little of the course has a reading', () => {
    const long = { coverage: 1, links: [{ from: 0, to: 0.1, maxKmh: 60, linkId: 'a' }, { from: 0.1, to: 1, maxKmh: 60, linkId: 'b' }] };
    expect(courseTraffic(long, [reading('a', 50)])).toBeNull();
    expect(courseTraffic(road, [])).toBeNull();
    expect(courseTraffic(null, [reading('a', 50)])).toBeNull();
  });

  it('uses the matched portion for the threshold when reporting the whole-course share', () => {
    const partial = { coverage: 0.5, links: [
      { from: 0, to: 0.25, maxKmh: 60, linkId: 'a' },
      { from: 0.25, to: 0.5, maxKmh: 60, linkId: 'b' },
    ] };
    expect(courseTraffic(partial, [reading('a', 50)])?.covered).toBeCloseTo(0.25);
  });

  it('carries a base link reading over the pieces the node-link data split it into', () => {
    const split = { coverage: 1, links: [
      { from: 0, to: 0.2, maxKmh: 40, linkId: '2650024100' }, { from: 0.2, to: 0.5, maxKmh: 40, linkId: '2650024101' },
      { from: 0.5, to: 0.6, maxKmh: 40, linkId: '2660000900' }, { from: 0.6, to: 1, maxKmh: 40, linkId: '2650024102' },
    ] };
    const traffic = courseTraffic(split, [reading('2650024100', 40)])!;
    // …4101 follows its base; …4102 comes after another link, so it does not.
    expect(traffic.covered).toBeCloseTo(0.5);
    expect(traffic.readLinks).toBe(2);
  });

  it('reads the live 미시령 (SS1) response of 2026-12-08 17:55 as smooth over nearly all of the course', () => {
    const ss1 = getCourseRoad('SS1')!;
    const live = '2650024100 64|2650024200 37|2650024300 39|2650024400 36|2650025501 54|2650031000 58.3|2650031100 75|2650033500 71.5|2650033600 70.5|2650033700 70.7|2650033800 70.7|2650033900 69.3|2650034000 71.3|2650034100 75.3|2650034200 66.3|2650034300 75|2650035000 70.7|2650035100 71.3|2650035200 59.3|2650035300 74.3|2650035400 61.7|2650318900 75|2650319000 60|2660000702 37.5|2660000703 35|2660000704 40.5|2660000801 39.5|2660000803 46|2660000804 6|2660015500 43|2660015600 35|2660015700 56|2660015800 71|2660015900 51|2660016000 64.3|2660335600 28|2660335700 25|2660338400 93|2660338500 59.5'.split('|').map(pair => {
      const [linkId, speed] = pair.split(' ');
      return reading(linkId, Number(speed), '20261208175500');
    });
    const traffic = courseTraffic(ss1, live)!;
    expect(traffic.covered).toBeGreaterThan(0.98);
    expect(traffic.level).toBe('smooth');
    expect(traffic.avgKmh).toBeGreaterThan(40);
    expect(traffic.avgKmh).toBeLessThan(50);
  });
});
