export type Occupancy = 'unknown' | 'outside' | 'inside' | 'exit_candidate';
export type Visit = {
  visit_seq: number;
  occupancy: Occupancy;
  exited_at_utc_ms: number | null;
  last_notification_requested_at_utc_ms: number | null;
};
export const newVisit: Visit = {
  visit_seq: 0, occupancy: 'unknown', exited_at_utc_ms: null, last_notification_requested_at_utc_ms: null,
};
export type Observation = 'enter' | 'exit' | 'confirmed_outside';
export type Delivery = 'in_app' | 'dispatching' | 'suppressed';
const EXIT_DELAY = 5 * 60_000;
const COOLDOWN = 6 * 60 * 60_000;

export function transition(visit: Visit, event: Observation, now: number, delivery: Delivery):
  { visit: Visit; intent?: Delivery } {
  if (visit.occupancy === 'unknown') {
    return { visit: { ...visit, occupancy: event === 'enter' ? 'inside' : 'outside' } };
  }
  if (event === 'confirmed_outside') {
    return { visit: { ...visit, occupancy: 'outside', exited_at_utc_ms: visit.exited_at_utc_ms ?? now } };
  }
  if (event === 'exit') {
    if (visit.occupancy !== 'inside') return { visit };
    return { visit: { ...visit, occupancy: 'exit_candidate', exited_at_utc_ms: now } };
  }
  if (visit.occupancy === 'inside') return { visit };
  if (visit.occupancy === 'exit_candidate' &&
    (visit.exited_at_utc_ms === null || now - visit.exited_at_utc_ms < EXIT_DELAY)) {
    return { visit: { ...visit, occupancy: 'inside', exited_at_utc_ms: null } };
  }
  const last = visit.last_notification_requested_at_utc_ms;
  const intent = last !== null && now - last < COOLDOWN ? 'suppressed' : delivery;
  return {
    visit: { visit_seq: visit.visit_seq + 1, occupancy: 'inside', exited_at_utc_ms: null,
      last_notification_requested_at_utc_ms: intent === 'suppressed' ? last : now },
    intent,
  };
}
