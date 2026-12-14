import archive from '@/data/generated/archive.json';
import tracks from '@/data/generated/trackRoutes.json';

export const catalog = archive.items;
export const catalogTotals = {
  winding: catalog.filter(v => v.category === 'winding').length,
  circuit: catalog.filter(v => v.category === 'circuit').length,
  drawings: catalog.reduce((sum, v) => sum + v.views.length, 0),
  trackVenues: new Set(tracks.routes.map(r => r.venueId)).size,
  trackLayouts: tracks.routes.length,
};
export type Venue = (typeof catalog)[number];
export type Drawing = Venue['views'][number];
export const categories = {
  all: '전체', domestic: '국내', winding: '와인딩', circuit: '서킷', id: '이니셜 D', gt: '그란 투리스모', f1: 'F1',
};
export type Category = keyof typeof categories;

const normalize = (value: string) => value.normalize('NFC').toLowerCase().replace(/\s+/g, '');

export function filterCatalog(category: Category, query: string) {
  const key = normalize(query);
  return catalog.filter(v => {
    if (category === 'winding' || category === 'circuit') {
      if (v.category !== category) return false;
    } else if (category !== 'all') {
      const tags = category === 'domestic' ? ['kr', 'kc'] : category === 'f1' ? ['wc', 'nc', 'test'] : [category];
      if (!v.tags.some(t => tags.includes(t))) return false;
    }
    return !key || [v.name, v.country, v.id, v.summary, ...v.views.map(view => view.label)]
      .some(value => normalize(value).includes(key));
  });
}

export function trackFor(venueId: string, key: string) {
  return tracks.routes.find(track => track.id === key && track.venueId === venueId);
}

export function description(v: Venue) {
  if (!v.hasPoint) return v.views.length ? '도면 감상 전용' : '문헌 자료';
  if (!v.views.length) return '위치 자료 · 도면 없음';
  if (v.category === 'circuit') return '서킷';
  if (v.category === 'winding') return '와인딩';
  return '아카이브';
}
