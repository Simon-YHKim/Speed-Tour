import { createResponseHandler, nearbyPath } from './response';
import { currentAnchor, identifier, movedRegistrationDistance, sameRegions, selectRegions } from './regions';
import { newVisit, transition } from './visit';

const courses = Array.from({ length: 25 }, (_, i) => ({ id: String(i), alert: { lat: 0, lon: i, validUntil: null } }));
it('reserves one distant trip and four distinct eligible favorites; fills remaining slots by distance', () => {
  const regions = selectRegions([...courses, courses[0], { id: 'closed', alert: null }], '24',
    ['24','23','22','21','21','20','19'], new Set(['22']), { lat: 0, lon: 0 }, 500, 'r1', 0);
  expect(regions.map(r => r.id)).toEqual(['24','23','21','20','19', ...courses.slice(0,15).map(c => c.id)]);
  expect(new Set(regions.map(r => r.id)).size).toBe(20);
  expect(identifier(regions[0])).toBe('venue:24:r1');
  expect(sameRegions(regions, [...regions].reverse())).toBe(true);
  expect(sameRegions(regions, [{ ...regions[0], radius: 3000 }, ...regions.slice(1)])).toBe(false);
  expect(sameRegions(regions, [{ ...regions[0], revision: 'r2' }, ...regions.slice(1)])).toBe(false);
});
it('uses only nominated places without a fix, filters expired anchors, and rechecks distance at 5 km', () => {
  expect(selectRegions(courses, null, ['23'], new Set(), null, 1000, 'r', 0).map(r => r.id)).toEqual(['23']);
  expect(currentAnchor({ ...courses[0].alert, validUntil: '2000-01-01' }, Date.now())).toBe(false);
  expect(movedRegistrationDistance(courses[0].alert, {lat: 0, lon: .044})).toBe(false);
  expect(movedRegistrationDistance(courses[0].alert, {lat: 0, lon: .045})).toBe(true);
});
it('requires confirmed exit even after six hours; a short boundary bounce stays in the same visit', () => {
  const inside = transition({ ...newVisit, occupancy: 'outside' }, 'enter', 1, 'in_app').visit;
  const t = 1 + 6 * 3600_000;
  expect(transition(inside, 'enter', t, 'dispatching').intent).toBeUndefined();
  const exit = transition(inside, 'exit', t, 'dispatching').visit;
  expect(transition(exit, 'enter', t + 299_999, 'dispatching').intent).toBeUndefined();
  expect(transition(exit, 'enter', t + 300_000, 'dispatching').intent).toBe('dispatching');
  const outside = transition(inside, 'confirmed_outside', t, 'in_app').visit;
  expect(transition(outside, 'enter', t + 1, 'in_app').intent).toBe('in_app');
});
const valid = { identifier: 'near/JP01/2', action: 'tap', data: { v: 1, kind: 'nearby', venueId: 'JP01', visitId: 2 } };
it('opens only the matching receipt and default action, once for concurrent and replayed taps', async () => {
  const claim = jest.fn().mockResolvedValueOnce('opened').mockResolvedValue('duplicate');
  const open = jest.fn();
  const handler = () => createResponseHandler('tap', id => id === 'JP01', claim, open);
  const receive = handler();
  await receive({ ...valid, action: 'dismiss' });
  await Promise.all([receive(valid), receive(valid)]);
  await handler()(valid);
  expect(open.mock.calls).toEqual([['JP01']]);
});
it.each([{ ...valid, data: { ...valid.data, url: '/drive' } }, { ...valid, identifier: 'near/JP01/8' },
  { ...valid, data: { ...valid.data, venueId: 'unknown' } }])('returns invalid nearby payloads to the list', async tap => {
  const open = jest.fn();
  const claim = jest.fn();
  await createResponseHandler('tap', id => id === 'JP01', claim, open)(tap);
  expect(open).toHaveBeenCalledWith(null);
  expect(claim).not.toHaveBeenCalled();
});
it('accepts only the canonical nearby URL', () => {
  const known = (id: string) => id === 'JP01';
  expect(nearbyPath('rallyroadbook://venue/JP01?source=nearby',known)).toBe('/venue/JP01?source=nearby');
  for (const url of ['https://venue/JP01?source=nearby','rallyroadbook://venue/JP01',
    'rallyroadbook://drive','rallyroadbook://venue/JP01?source=nearby&start=1','rallyroadbook://venue/old?source=nearby']) {
    expect(nearbyPath(url,known)).toBe('/nearby');
  }
});
