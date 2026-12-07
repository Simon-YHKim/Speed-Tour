export type Coordinate = { lat: number; lon: number };
type Endpoint = Coordinate & { label: string };

export type Course = {
  id: string;
  name: string;
  region: string;
  summary: string;
  entry: Endpoint | null;
  exit: Endpoint | null;
  route: Coordinate[];
};

export type NearbyResult = { course: Course; distanceKm: number; bearing: number | null };
export const RADIUS_KM = 25;

const EARTH_KM = 6371.0088;
const RAD = Math.PI / 180;
const directions = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'];
const deltaLon = (from: number, to: number) => ((to - from + 540) % 360) - 180;

export function haversineKm(from: Coordinate, to: Coordinate) {
  const a = Math.sin((to.lat - from.lat) * RAD / 2) ** 2 +
    Math.cos(from.lat * RAD) * Math.cos(to.lat * RAD) * Math.sin(deltaLon(from.lon, to.lon) * RAD / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(Math.min(1, a)));
}

export function bearingDegrees(from: Coordinate, to: Coordinate): number | null {
  const dl = deltaLon(from.lon, to.lon) * RAD;
  if (from.lat === to.lat && dl === 0) return null;
  const a = from.lat * RAD;
  const b = to.lat * RAD;
  const east = Math.sin(dl) * Math.cos(b);
  const north = Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(dl);
  return (Math.atan2(east, north) / RAD + 360) % 360;
}

export function compass8(degrees: number) {
  return directions[Math.round(((degrees % 360 + 360) % 360) / 45) % 8];
}

export function describeDistance(km: number, bearing: number | null, spoken = false) {
  const direction = bearing === null ? '기준점과 같은 위치' : compass8(bearing) + '쪽';
  const value = km < 1 ? Math.round(km * 1000) : km.toFixed(1);
  const unit = km < 1 ? (spoken ? '미터' : ' m') : (spoken ? '킬로미터' : ' km');
  return `${direction} ${value}${unit}`;
}

/** Kilometres east and north of the origin, at the origin's latitude. */
export function projectLocal(origin: Coordinate, point: Coordinate) {
  return {
    x: deltaLon(origin.lon, point.lon) * RAD * EARTH_KM * Math.cos(origin.lat * RAD),
    y: (point.lat - origin.lat) * RAD * EARTH_KM,
  };
}

// A road can pass through the search circle even when both vertices are outside it.
export function nearestOnSegment(center: Coordinate, start: Coordinate, end: Coordinate): Coordinate {
  const line = projectLocal(start, end);
  const offset = projectLocal(start, center);
  const length2 = line.x ** 2 + line.y ** 2;
  const t = length2 ? (offset.x * line.x + offset.y * line.y) / length2 : 0;
  if (t <= 0) return start;
  if (t >= 1) return end;
  return { lat: start.lat + t * (end.lat - start.lat), lon: start.lon + t * deltaLon(start.lon, end.lon) };
}

export function nearbyCourses(center: Coordinate, courses: readonly Course[], radiusKm = RADIUS_KM) {
  const results: NearbyResult[] = [];
  for (const course of courses) {
    let nearest: Coordinate | null = null;
    let distanceKm = Infinity;
    function consider(point: Coordinate | null) {
      if (!point) return;
      const km = haversineKm(center, point);
      if (km < distanceKm) {
        nearest = point;
        distanceKm = km;
      }
    }
    consider(course.entry);
    consider(course.exit);
    consider(course.route[0] ?? null);
    for (let i = 1; i < course.route.length; i++) {
      consider(nearestOnSegment(center, course.route[i - 1], course.route[i]));
    }
    if (nearest && distanceKm <= radiusKm) {
      results.push({ course, distanceKm, bearing: bearingDegrees(center, nearest) });
    }
  }
  return results.sort((a, b) => a.distanceKm - b.distanceKm || a.course.id.localeCompare(b.course.id));
}
