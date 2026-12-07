import { haversineKm, type Coordinate } from '@/geo/nearby';

export type Radius = 500 | 1000 | 3000;
export type Anchor = Coordinate & { validUntil: string | null };
type Candidate = { id: string; alert: Anchor | null };
export type Region = Coordinate & { id: string; revision: string; radius: Radius };

export function currentAnchor(anchor: Anchor | null, now: number): anchor is Anchor {
  return !!anchor && (anchor.validUntil === null || Date.parse(anchor.validUntil) >= now);
}

export function selectRegions(courses: readonly Candidate[], trip: string | null, saved: readonly string[],
  muted: ReadonlySet<string>, center: Coordinate | null, radius: Radius, revision: string, now: number) {
  const available = new Map<string, Region>();
  for (const { id, alert } of courses) {
    if (!muted.has(id) && currentAnchor(alert, now)) {
      available.set(id, { id, lat: alert.lat, lon: alert.lon, radius, revision });
    }
  }
  const selected: Region[] = [];
  function take(id: string) {
    const region = available.get(id);
    if (!region) return false;
    selected.push(region);
    available.delete(id);
    return true;
  }
  if (trip) take(trip);
  let favorites = 0;
  for (const id of saved) {
    if (take(id) && ++favorites === 4) break;
  }
  if (center) {
    const nearby = Array.from(available.values(), region => ({ region, km: haversineKm(center, region) }));
    nearby.sort((a, b) => a.km - b.km || a.region.id.localeCompare(b.region.id));
    selected.push(...nearby.slice(0, 20 - selected.length).map(item => item.region));
  }
  return selected;
}

export function identifier(region: Pick<Region, 'id' | 'revision'>) {
  return `venue:${region.id}:${region.revision}`;
}

type Condition = Pick<Region, 'id' | 'revision' | 'radius'>;
export function sameRegions(a: readonly Condition[], b: readonly Condition[]) {
  if (a.length !== b.length) return false;
  const keys = new Set(a.map(r => identifier(r) + '/' + r.radius));
  return b.every(r => keys.delete(identifier(r) + '/' + r.radius)) && keys.size === 0;
}

export function movedRegistrationDistance(last: Coordinate | null, point: Coordinate) {
  return !last || haversineKm(last, point) >= 5;
}
