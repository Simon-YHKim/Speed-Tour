import type { CourseRoad } from '@/data/road';

/** One link's live reading from the ITS traffic feed. */
export type LinkSpeed = { linkId: string; speedKmh: number; createdAt: string | null };

export type TrafficLevel = 'smooth' | 'slow' | 'jam';
export type CourseTraffic = {
  /** Length-weighted average over the course links that had a reading. */
  avgKmh: number;
  level: TrafficLevel | null;
  /** Share of the matched course length that had a reading, 0–1. */
  covered: number;
  readLinks: number;
  courseLinks: number;
  /** Newest reading time as reported by the feed (YYYYMMDDHHmmss, local time), or null. */
  createdAt: string | null;
};

/** Below this share of the matched course with a reading, the app says it has no traffic for the course. */
export const trafficCoverageMin = 0.3;

/**
 * Live speed on a course from the links the course follows. Readings for other roads in the box are ignored.
 * The level compares each link with its legal limit when the data has one: below half is a jam, below 80% is slow.
 */
export function courseTraffic(road: CourseRoad | null, readings: readonly LinkSpeed[]): CourseTraffic | null {
  if (!road || road.links.length === 0) return null;
  const byId = new Map(readings.filter(r => Number.isFinite(r.speedKmh) && r.speedKmh >= 0).map(r => [r.linkId, r]));
  const matched = road.links.reduce((sum, link) => sum + (link.to - link.from), 0);
  let read = 0, weighted = 0, ratioWeighted = 0, ratioLength = 0;
  const readIds = new Set<string>();
  let createdAt: string | null = null;
  for (const link of road.links) {
    const reading = byId.get(link.linkId);
    if (!reading) continue;
    const length = link.to - link.from;
    read += length;
    weighted += reading.speedKmh * length;
    readIds.add(link.linkId);
    if (link.maxKmh) {
      ratioWeighted += Math.min(1.5, reading.speedKmh / link.maxKmh) * length;
      ratioLength += length;
    }
    if (reading.createdAt && (!createdAt || reading.createdAt > createdAt)) createdAt = reading.createdAt;
  }
  const covered = matched > 0 ? read / matched : 0;
  if (readIds.size === 0 || covered < trafficCoverageMin) return null;
  const ratio = ratioLength > 0 ? ratioWeighted / ratioLength : null;
  return {
    avgKmh: weighted / read,
    level: ratio === null ? null : ratio < 0.5 ? 'jam' : ratio < 0.8 ? 'slow' : 'smooth',
    covered, readLinks: readIds.size, courseLinks: new Set(road.links.map(l => l.linkId)).size, createdAt,
  };
}

export const trafficLabel: Record<TrafficLevel, string> = { smooth: '원활', slow: '서행', jam: '정체' };
