import data from '@/data/generated/missions.json';
import { bearingDegrees, haversineKm, RADIUS_KM, projectLocal, type Coordinate } from '@/geo/nearby';

export type Mission = {
  id: string;
  kind: 'winding' | 'circuit';
  name: string;
  country: string;
  region: string;
  summary: string;
  source: string | null;
  point: Coordinate;
  entryLabel: string | null;
  browseOnly: boolean;
};
export const missionVenues = data.venues as Mission[];
export const MISSION_RADIUS_KM = RADIUS_KM;
export const missionKind = { winding: '와인딩', circuit: '서킷' } as const;
export type MissionResult = { venue: Mission; km: number; bearing: number | null };

export function nearbyMissions(center: Coordinate, venues: readonly Mission[] = missionVenues): MissionResult[] {
  return venues.flatMap(venue => {
    const km = haversineKm(center, venue.point);
    return km <= MISSION_RADIUS_KM ? [{ venue, km, bearing: bearingDegrees(center, venue.point) }] : [];
  }).sort((a, b) => a.km - b.km || a.venue.id.localeCompare(b.venue.id));
}

export type MapFrame = { width: number; height: number };
type MapMarker = {
  x: number; y: number; angle: number | null; results: MissionResult[];
};

export function placeMarkers(center: Coordinate, frame: MapFrame, scale: number, inset: number, results: readonly MissionResult[]) {
  const placed: MapMarker[] = [];
  const halfWidth = Math.max(1, frame.width / 2 - inset);
  const halfHeight = Math.max(1, frame.height / 2 - inset);
  for (const result of results) {
    const offset = projectLocal(center, result.venue.point);
    const x = offset.x * scale, y = -offset.y * scale;
    const stretch = Math.max(1, Math.abs(x) / halfWidth, Math.abs(y) / halfHeight);
    const at = { x: frame.width / 2 + x / stretch, y: frame.height / 2 + y / stretch };
    const prior = placed.find(marker => Math.hypot(marker.x - at.x, marker.y - at.y) < inset * 2);
    if (prior) prior.results.push(result);
    else placed.push({ ...at, angle: stretch > 1 ? Math.atan2(x, -y) * 180 / Math.PI : null, results: [result] });
  }
  return placed;
}
