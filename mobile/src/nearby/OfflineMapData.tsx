import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import type { Coordinate } from '@/geo/nearby';
import type { MapFrame } from './missions';
import { mapLayers, offlineBounds, type BasemapFeature } from './offlineBasemap';

type Query = { center: Coordinate; frame: MapFrame; spanKm: number; scale: number };
type Props = { query: Query; onLoad: (query: Query, features: BasemapFeature[]) => void };

const limits = { green: 300, water: 250, stream: 180, local: 1400, road: 1900, place: 120 };
const reportUnavailable = (error: unknown) => { console.warn('Offline Korea map unavailable', error); };

export function OfflineMapData(props: Props) {
  if (Platform.OS === 'web') return null;
  return <SQLiteProvider databaseName="speedtour-korea-261209-v2.db"
    assetSource={{ assetId: require('@/data/generated/korea-osm.db') }} onError={reportUnavailable}>
    <ReadLayers {...props} />
  </SQLiteProvider>;
}

function ReadLayers({ query, onLoad }: Props) {
  const db = useSQLiteContext();
  useEffect(() => {
    let live = true;
    const { center, frame, scale, spanKm } = query;
    const viewport = offlineBounds(center, frame, scale);
    const cells = offlineCells(viewport);
    if (!cells.length) return;
    const { west, east, south, north } = viewport;
    const detail = spanKm <= 18 ? 1 : 0;
    const layers = detail ? mapLayers : mapLayers.filter(layer => layer !== 'local');
    void Promise.all(layers.map(kind => db.getAllAsync<BasemapFeature>(`
      SELECT f.kind, f.name, f.path
      FROM (SELECT DISTINCT id FROM cells WHERE cell IN (${cells.map(() => '?').join(',')})) AS c
      CROSS JOIN features AS f ON f.id = c.id
      WHERE f.east >= ? AND f.west <= ? AND f.north >= ? AND f.south <= ? AND f.kind = ? AND f.detail <= ?
      ORDER BY f.rank DESC, f.id LIMIT ?`, ...cells, west * 10000, east * 10000, south * 10000, north * 10000,
    kind, detail, limits[kind])))
      .then(rows => { if (live) onLoad(query, rows.flat()); }, error => { if (live) reportUnavailable(error); });
    return () => { live = false; };
  }, [db, query, onLoad]);
  return null;
}

function offlineCells({ west, east, south, north }: ReturnType<typeof offlineBounds>) {
  const cells = [];
  // The packaged extract is indexed in 0.2-degree cells. Clamp the scan to Korea.
  for (let y = Math.floor(Math.max(32, south) * 5); y <= Math.floor(Math.min(39, north) * 5); y++) {
    for (let x = Math.floor(Math.max(124, west) * 5); x <= Math.floor(Math.min(133, east) * 5); x++) {
      cells.push(y * 1000 + x);
    }
  }
  return cells;
}
