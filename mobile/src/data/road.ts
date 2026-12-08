import road from './generated/road.json';

/** One node-link link along a course, as fractions of the course in its A→B direction. */
export type RoadLink = { from: number; to: number; maxKmh: number | null; linkId: string };
export type CourseRoad = { coverage: number; links: RoadLink[] };

type Stored = { coverage: number; links: [number, number, number | null, string][] };
const courses = road.courses as unknown as Record<string, Stored | undefined>;

/** The dataset name and version for credits, or null when the app was built without road data. */
export const roadDataset = road.dataset ? { name: road.dataset as string, version: road.version as unknown as string } : null;

export function getCourseRoad(courseId: string | null | undefined): CourseRoad | null {
  const stored = courseId ? courses[courseId] : undefined;
  if (!stored) return null;
  return {
    coverage: stored.coverage,
    links: stored.links.map(([from, to, maxKmh, linkId]) => ({ from, to, maxKmh, linkId })),
  };
}
