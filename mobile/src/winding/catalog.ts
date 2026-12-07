import winding from '@/data/generated/winding.json';
import { decodeRoute } from '@/data/route';
import { type Coordinate, type Course, nearbyCourses } from '@/geo/nearby';

type RecordData = (typeof winding.venues)[number];
export type WindingCourse = Course & Omit<RecordData, 'routeE6Delta' | 'km'> & { km: number | null };
export type Direction = 'AB' | 'BA';

const courses: WindingCourse[] = winding.venues.map(({ routeE6Delta, ...course }) => ({
  ...course,
  route: decodeRoute(routeE6Delta).map(([lon, lat]) => ({ lat, lon })),
})).sort((a, b) => Number(b.sourceTags.includes('kr')) - Number(a.sourceTags.includes('kr'))
  || a.id.localeCompare(b.id, 'en', { numeric: true }));
const byId = new Map(courses.map(course => [course.id, course]));

export function findCourse(id: unknown) {
  return typeof id === 'string' ? byId.get(id) : undefined;
}

export function sourceBadges(tags: readonly string[]) {
  return tags.flatMap(tag => tag === 'kr' ? ['국내'] : tag === 'id' ? ['이니셜 D'] : []);
}

export function isBrowseOnly(course: Pick<WindingCourse, 'journal' | 'eligibility'>) {
  return !course.journal || course.eligibility !== 'hud_candidate';
}

export function endpointStatus(course: Pick<Course, 'entry' | 'exit'>) {
  return course.entry && course.exit ? '진출입 확인' : '일부 자료만 있음';
}

/** No location means the entire catalog remains available, including courses without endpoints. */
export function listCourses(center: Coordinate | null): { course: WindingCourse; distanceKm: number | null }[] {
  if (!center) return courses.map(course => ({ course, distanceKm: null }));
  return nearbyCourses(center, courses).map(({ course, distanceKm }) => ({
    course: byId.get(course.id)!, distanceKm,
  }));
}

export function selectDirection(course: WindingCourse, requested: unknown) {
  const reverse = course.reverseAllowed === true && requested === 'BA';
  const direction: Direction = reverse ? 'BA' : 'AB';
  const entry = reverse ? course.exit : course.entry;
  const exit = reverse ? course.entry : course.exit;
  return {
    direction, entry, exit, label: reverse ? 'B → A' : 'A → B',
    entryLetter: reverse ? 'B' : 'A', exitLetter: reverse ? 'A' : 'B',
    params: { id: course.id, direction },
    guide: entry ? {
      pathname: '/guide/[id]' as const,
      params: { id: course.id, direction, endpoint: reverse ? 'exit' : 'entry' },
    } : null,
  };
}

export function formatDistance(km: number) {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
}

export function arrivalStatus(distanceKm: number | null) {
  if (distanceKm === null) return '위치 부족';
  return distanceKm <= 0.150 ? '도착 확인' : '접근 중';
}
