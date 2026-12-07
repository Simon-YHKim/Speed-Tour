import winding from './generated/winding.json';

export const windingCourses = winding.venues;
export type WindingCourse = (typeof windingCourses)[number];

const byId = new Map(windingCourses.map((course) => [course.id, course]));

export function getWindingCourse(id: string) {
  return byId.get(id);
}
