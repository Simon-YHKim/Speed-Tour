import type { Journal } from '@/storage/journal';

type Row = Pick<Journal, 'venue_id' | 'distance_m' | 'elapsed_ms'>;

/** Card totals. Time and distance only: public-road records carry no speed ranking or best times. */
export function driverStats(journals: readonly Row[], eligibleIds: readonly string[]) {
  const eligible = new Set(eligibleIds);
  const driven = new Set(journals.flatMap(row => row.venue_id && eligible.has(row.venue_id) ? [row.venue_id] : []));
  return {
    journals: journals.length,
    courses: driven.size,
    eligible: eligible.size,
    distanceM: journals.reduce((sum, row) => sum + row.distance_m, 0),
    elapsedMs: journals.reduce((sum, row) => sum + row.elapsed_ms, 0),
  };
}
