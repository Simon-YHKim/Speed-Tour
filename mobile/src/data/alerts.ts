import { anchors } from '../../../_source/RallyRoadbook_v2.1/data/alert-anchors.json';
import { venues } from './generated/missions.json';
import { getWindingCourse, windingCourses } from './winding';

// Discovery anchors are vehicle entrances, independent of timing gates and HUD eligibility.
const entrances = anchors.filter(a => a.kind === 'circuit' && a.accessState === 'enabled_snapshot').map(a => ({
  id: a.venueId, name: a.name, region: venues.find(v => v.id === a.venueId)?.region ?? '서킷',
  credit: a.sourceUrls[0], km: null,
  entry: { lat: a.latitude, lon: a.longitude, label: a.label },
  alert: { lat: a.latitude, lon: a.longitude, label: a.label, validUntil: a.validUntil as string | null },
}));

export const alertPlaces = [...windingCourses, ...entrances];
export const getCircuitAccess = (id: string) => entrances.find(entrance => entrance.id === id);
export const getAlertPlace = (id: string) => getWindingCourse(id) ?? getCircuitAccess(id);
export function savedPlace(id: string) {
  const known = getAlertPlace(id);
  if (known) return known;
  const circuit = venues.find(v => v.kind === 'circuit' && v.id === id);
  return circuit && { name: circuit.name, entry: null, alert: null };
}
