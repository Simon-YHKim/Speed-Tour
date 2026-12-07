import { bearingDegrees, compass8, type Course, haversineKm, nearbyCourses, projectLocal } from './nearby';

const seoul = { lat: 37.5665, lon: 126.9780 };
const busan = { lat: 35.1796, lon: 129.0756 };
const origin = { lat: 0, lon: 0 };

it('measures Seoul City Hall to Busan City Hall on a mean-radius Earth', () => {
  expect(haversineKm(seoul, busan)).toBeCloseTo(325.1, 0);
  expect(bearingDegrees(seoul, busan)).toBeCloseTo(144, 0);
  expect(haversineKm(busan, seoul)).toBe(haversineKm(seoul, busan));
  expect(haversineKm(seoul, seoul)).toBe(0);
  expect(bearingDegrees(seoul, seoul)).toBeNull();
});

it('names all eight bearings, including sector and wraparound boundaries', () => {
  expect([0, 45, 90, 135, 180, 225, 270, 315].map(compass8)).toEqual(
    ['북', '북동', '동', '남동', '남', '남서', '서', '북서'],
  );
  expect([22.49, 22.5, 337.5, -45, 360].map(compass8)).toEqual(['북', '북동', '북', '북서', '북']);
});

it('projects kilometres east/north with longitude scaled at the center latitude', () => {
  const start = { lat: 60, lon: 179.5 };
  const xy = projectLocal(start, { lat: 59, lon: -179.5 });
  expect(xy.x).toBeCloseTo(55.598, 3);
  expect(xy.y).toBeCloseTo(-111.195, 3);
  expect(projectLocal(start, start)).toEqual({ x: 0, y: 0 });
});

const empty: Course = { id: 'empty', name: '', region: '', summary: '', entry: null, exit: null, route: [] };
const road = { ...empty, id: 'road', route: [{ lat: 0.1, lon: -1 }, { lat: 0.1, lon: 1 }] };
const pin = { ...empty, id: 'pin', entry: { lat: 0, lon: 0.2, label: '' } };

it('includes a crossing segment without inventing pins, and sorts by the closest line or endpoint', () => {
  const outside = { ...empty, id: 'far', route: [{ lat: 1, lon: 1 }] };
  const exit = { ...empty, id: 'exit', exit: { ...origin, label: '' } };
  const results = nearbyCourses(origin, [pin, empty, road, outside, exit]);
  expect(results.map(r => r.course.id)).toEqual(['exit', 'road', 'pin']);
  expect(results[0].bearing).toBeNull();
  expect(results[1].distanceKm).toBeCloseTo(11.1195, 4);
  expect(results[1].bearing).toBeCloseTo(0);
  expect(results[2].bearing).toBeCloseTo(90);
});

it('includes the radius boundary and handles repeated vertices and ties', () => {
  const point = pin.entry;
  const repeated = { ...empty, id: 'aa', route: [point, point] };
  const radius = haversineKm(origin, point);
  expect(nearbyCourses(origin, [pin, repeated], radius).map(r => r.course.id)).toEqual(['aa', 'pin']);
  expect(nearbyCourses(origin, [repeated], radius - 0.001)).toEqual([]);
});
