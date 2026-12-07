type VenueLike = {
  eligibility: string;
  entry: unknown | null;
  exit: unknown | null;
  sourceTags: readonly string[];
};

export type CatalogSummary = {
  total: number;
  hudCandidates: number;
  browseOnly: number;
  missingEndpoints: number;
  bySource: Record<string, number>;
};

/** Counts G14 shows: what the bundled catalog covers and where its data is thin. */
export function summarizeCatalog(venues: readonly VenueLike[]): CatalogSummary {
  const bySource: Record<string, number> = {};
  let hudCandidates = 0;
  let missingEndpoints = 0;
  for (const venue of venues) {
    if (venue.eligibility === 'hud_candidate') hudCandidates++;
    if (venue.entry === null || venue.exit === null) missingEndpoints++;
    for (const tag of venue.sourceTags) bySource[tag] = (bySource[tag] ?? 0) + 1;
  }
  return { total: venues.length, hudCandidates, browseOnly: venues.length - hudCandidates, missingEndpoints, bySource };
}

export const sourceLabel: Record<string, string> = { kr: '국내', id: '이니셜 D' };
