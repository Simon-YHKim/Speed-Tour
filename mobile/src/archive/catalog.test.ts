import { expect, it } from '@jest/globals';

import { catalog, filterCatalog, trackFor } from './catalog';

it('uses category, series tags and names independently', () => {
  expect(filterCatalog('all', '')).toHaveLength(325);
  expect(filterCatalog('circuit', '')).toHaveLength(60);
  expect(filterCatalog('circuit', '인제 스피디움')[0].views).toHaveLength(3);
  expect(filterCatalog('gt', '알자스')[0].hasPoint).toBe(false);
  expect(filterCatalog('all', ' 알 자스 '.normalize('NFD')).map(v => v.id)).toEqual(['GT-2']);
  expect(filterCatalog('f1', '').every(v => v.tags.some(t => ['wc','nc','test'].includes(t)))).toBe(true);
  expect(filterCatalog('domestic', '미시령')[0].category).toBe('winding');
});

it('does not promote preview drawings or unrelated layouts to track routes', () => {
  expect(catalog.flatMap(item => item.views.filter(view => trackFor(item.id, view.key)))).toHaveLength(7);
  expect(trackFor('KR-INJE', 'KR-INJE::full')?.gateId).toBeTruthy();
  expect(trackFor('KR-INJE', 'KR-INJE::south')).toBeUndefined();
  expect(trackFor('SS1', 'KR-INJE::full')).toBeUndefined();
});
