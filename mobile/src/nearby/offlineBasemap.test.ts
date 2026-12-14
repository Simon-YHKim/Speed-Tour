import { offlineBounds, offlineLayers, visibleLabels } from './offlineBasemap';

const center = { lat: 37.5, lon: 127 };
const frame = { width: 200, height: 200 };

it('projects offline roads, polygon rings and place labels into the same map coordinates', () => {
  const { paths, labels } = offlineLayers([
    { kind: 'road', path: '1270000 375000 100 0', name: null },
    { kind: 'water', path: '1270000 375000 100 0 0 100;1270020 375020 0 20 20 0', name: null },
    { kind: 'place', path: '1270000 375000', name: '서울' },
  ], center, frame, 10);
  expect(paths.road).toBe('M100.0,100.0L108.8,100.0');
  expect(paths.water.match(/Z/g)).toHaveLength(2);
  expect(labels).toEqual([{ name: '서울', x: 100, y: 100 }]);
  const bounds = offlineBounds(center, frame, 10);
  expect(bounds.east - center.lon).toBeGreaterThan(bounds.north - center.lat);
});

it('keeps labels off the mission markers and favours the first non-overlapping name', () => {
  const labels = [{ name: '지도 중심', x: 100, y: 100 }, { name: '한강', x: 50, y: 50 },
    { name: '중복', x: 55, y: 51 }, { name: '가장자리', x: 2, y: 50 }];
  expect(visibleLabels(labels, frame, [{ x: 100, y: 100 }])).toEqual([labels[1]]);
});
