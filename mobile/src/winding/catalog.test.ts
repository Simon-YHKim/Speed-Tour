import { haversineKm } from '@/geo/nearby';
import { arrivalStatus, endpointStatus, findCourse, isBrowseOnly, listCourses, selectDirection, sourceBadges } from './catalog';

const misiryeong = findCourse('SS1')!;

it('reports arrival up to and including 150 metres and waits without a distance', () => {
  expect(arrivalStatus(null)).toBe('위치 부족');
  expect(arrivalStatus(0)).toBe('도착 확인');
  expect(arrivalStatus(0.15)).toBe('도착 확인');
  expect(arrivalStatus(0.1501)).toBe('접근 중');
});

it('keeps all 54 courses available without a location and rejects unknown IDs', () => {
  expect(listCourses(null)).toHaveLength(54);
  expect(listCourses(null).every(row => row.distanceKm === null)).toBe(true);
  expect(misiryeong.name).toBe('미시령 옛길');
  for (const id of ['missing', '', ['SS1'], undefined]) expect(findCourse(id)).toBeUndefined();
});

it('maps both source tags and keeps source separate from eligibility', () => {
  expect(sourceBadges(['kr', 'id'])).toEqual(['국내', '이니셜 D']);
  expect(sourceBadges([])).toEqual([]);
  expect(listCourses(null).filter(({ course }) => isBrowseOnly(course))).toHaveLength(4);
  expect(isBrowseOnly(misiryeong)).toBe(false);
  expect(isBrowseOnly({ journal: false, eligibility: 'hud_candidate' })).toBe(true);
  expect(isBrowseOnly({ journal: true, eligibility: 'browse_only' })).toBe(true);
  expect(endpointStatus(findCourse('JP09')!)).toBe('일부 자료만 있음');
});

it('keeps A as the entry and guide destination when reverse is not allowed', () => {
  expect(selectDirection(misiryeong, 'BA')).toEqual(selectDirection(misiryeong, 'AB'));
  expect(selectDirection(misiryeong, 'BA')).toMatchObject({
    direction: 'AB', entry: misiryeong.entry, exit: misiryeong.exit,
    guide: { params: { id: 'SS1', direction: 'AB', endpoint: 'entry' } },
  });
});

it('swaps both labeled points and the guide destination only for an approved B to A course', () => {
  const twoWay = { ...misiryeong, reverseAllowed: true };
  expect(selectDirection(twoWay, 'BA')).toMatchObject({
    label: 'B → A', entryLetter: 'B', entry: twoWay.exit, exit: twoWay.entry,
    guide: { params: { id: 'SS1', direction: 'BA', endpoint: 'exit' } },
  });
  expect(selectDirection({ ...twoWay, exit: null }, 'BA').guide).toBeNull();
  expect(selectDirection(twoWay, undefined).entry).toBe(twoWay.entry);
});

it('sorts nearby courses by the shortest distance to their real line or endpoints', () => {
  const results = listCourses(misiryeong.entry!);
  expect(results.length).toBeGreaterThan(1);
  expect(results[0]).toEqual({ course: misiryeong, distanceKm: 0 });
  const distances = results.map(row => row.distanceKm!);
  expect(distances).toEqual([...distances].sort((a, b) => a - b));
  expect(distances.every(km => km <= 25)).toBe(true);
  const withoutPins = findCourse('JP09')!;
  expect(listCourses(withoutPins.route[0])).toContainEqual({ course: withoutPins, distanceKm: 0 });
});

it('includes a course just inside 25 km and excludes it just outside', () => {
  const north = [...misiryeong.route, misiryeong.entry!, misiryeong.exit!].reduce((a, b) => a.lat > b.lat ? a : b);
  const kmPerDegree = haversineKm(north, { ...north, lat: north.lat + 1 });
  const atDistance = (km: number) => listCourses({ lon: north.lon, lat: north.lat + km / kmPerDegree });
  expect(atDistance(24.999).find(row => row.course === misiryeong)?.distanceKm).toBeCloseTo(24.999, 4);
  expect(atDistance(25.001).some(row => row.course === misiryeong)).toBe(false);
});
