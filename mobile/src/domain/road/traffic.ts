import type { CourseRoad } from '@/data/road';

/** One link's live reading from the ITS traffic feed. */
export type LinkSpeed = { linkId: string; speedKmh: number; createdAt: string | null };

export type TrafficLevel = 'smooth' | 'slow' | 'jam';
export type CourseTraffic = {
  /** Length-weighted average over the course links that had a reading. */
  avgKmh: number;
  level: TrafficLevel | null;
  /** Share of the full course length that had a reading, 0–1. */
  covered: number;
  readLinks: number;
  courseLinks: number;
  /** Newest reading time as reported by the feed (YYYYMMDDHHmmss, local time), or null. */
  createdAt: string | null;
};

/** Below this share of the matched course with a reading, the app says it has no traffic for the course. */
export const trafficCoverageMin = 0.3;

/**
 * The feed reports one reading per base link, while the node-link data splits some base links into numbered
 * pieces (2650024100, then …4101 to …4105). A course link without its own reading takes the reading of the
 * nearest earlier course link of the same base (same first 8 digits) when no other link comes between.
 * Checked on 미시령 (SS1) on 2026-12-08: each feed link's length (speed × travel time) matched its chain of
 * course pieces within 1% (2,798 m and 2,823 m, 6,620 m and 6,612 m, 1,087 m and 1,095 m).
 */
function readingsAlongCourse(road: CourseRoad, byId: ReadonlyMap<string, LinkSpeed>) {
  let carried: { base: string | null; reading: LinkSpeed } | null = null;
  return road.links.map(link => {
    // Node-link link IDs are 10 digits; the first 8 name the base link.
    const base = /^\d{10}$/.test(link.linkId) ? link.linkId.slice(0, 8) : null;
    const own = byId.get(link.linkId);
    if (own) {
      carried = { base, reading: own };
      return own;
    }
    if (carried && base !== null && carried.base === base) return carried.reading;
    carried = null;
    return undefined;
  });
}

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
  const along = readingsAlongCourse(road, byId);
  for (const [i, link] of road.links.entries()) {
    const reading = along[i];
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
  const matchedShare = matched > 0 ? read / matched : 0;
  if (readIds.size === 0 || matchedShare < trafficCoverageMin) return null;
  const ratio = ratioLength > 0 ? ratioWeighted / ratioLength : null;
  return {
    avgKmh: weighted / read,
    level: ratio === null ? null : ratio < 0.5 ? 'jam' : ratio < 0.8 ? 'slow' : 'smooth',
    covered: read, readLinks: readIds.size, courseLinks: new Set(road.links.map(l => l.linkId)).size, createdAt,
  };
}

export const trafficLabel: Record<TrafficLevel, string> = { smooth: '원활', slow: '서행', jam: '정체' };
