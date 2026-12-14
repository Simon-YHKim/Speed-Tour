import { expect, it } from '@jest/globals';
import { selectRegions } from '@/domain/proximity/regions';
import { alertPlaces, getAlertPlace, getCircuitAccess } from './alerts';

it('registers the five circuit entrances and 50 passes, never a layout gate or a drawing', () => {
  expect(alertPlaces.filter(place => place.alert)).toHaveLength(55);
  expect(getCircuitAccess('KR-INJE::full')).toBeUndefined();
  expect(getAlertPlace('KR-INJE')?.alert).toMatchObject({ lat: 38.0054124, lon: 128.2905929 });
  expect(getAlertPlace('SS1')?.alert).toBeTruthy();
  const nearest = selectRegions(alertPlaces, null, [], new Set(), { lat: 38.0054, lon: 128.2906 }, 1000, 'demo', 1);
  expect(nearest[0].id).toBe('KR-INJE');
  expect(nearest).toHaveLength(20);
});
