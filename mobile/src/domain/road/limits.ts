import type { CourseRoad } from '@/data/road';

/** Below this share of the course matched to road links, speed limits are not shown at all. */
export const limitCoverageMin = 0.8;

export type LimitStep = { fromM: number; toM: number; kmh: number };

/**
 * Legal speed limits along a course in metres, merged where neighbouring links share a limit.
 * `reverse` reads the course B→A. Stretches without a limit in the data stay out (no guessing).
 */
export function limitSteps(road: CourseRoad | null, lengthM: number, reverse = false): LimitStep[] | null {
  if (!road || road.coverage < limitCoverageMin || lengthM <= 0) return null;
  const steps: LimitStep[] = [];
  const links = road.links
    .filter(link => link.maxKmh !== null && link.to > link.from)
    .map(link => reverse ? { ...link, from: 1 - link.to, to: 1 - link.from } : link)
    .sort((a, b) => a.from - b.from);
  for (const link of links) {
    const fromM = link.from * lengthM, toM = link.to * lengthM, kmh = link.maxKmh!;
    const last = steps[steps.length - 1];
    if (last && last.kmh === kmh && fromM - last.toM < 1) last.toM = toM;
    else steps.push({ fromM, toM, kmh });
  }
  return steps.length ? steps : null;
}

/** The lowest and highest limit on a course for a one-line summary, or null when not shown. */
export function limitRange(road: CourseRoad | null) {
  const steps = limitSteps(road, 1);
  if (!steps) return null;
  const values = steps.map(step => step.kmh);
  return { min: Math.min(...values), max: Math.max(...values) };
}
