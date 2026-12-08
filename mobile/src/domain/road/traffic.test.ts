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
    expect(traffic.covered).toBeCloseTo(1);
    expect(traffic.createdAt).toBe('20261208103500');
  });

  it('counts a link split into two runs once', () => {
    const split = { coverage: 0.9, links: [...road.links, { from: 0.92, to: 1, maxKmh: 80, linkId: 'b' }] };
    const traffic = courseTraffic(split, [reading('a', 60), reading('b', 40)])!;
    expect(traffic.courseLinks).toBe(2);
    expect(traffic.readLinks).toBe(2);
    expect(traffic.covered).toBeCloseTo(1);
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
});
