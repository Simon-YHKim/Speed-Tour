import { projectLocal, type Coordinate } from '@/geo/nearby';
import type { MapFrame } from './missions';

export const mapLayers = ['green', 'water', 'stream', 'local', 'road', 'place'] as const;
type Layer = typeof mapLayers[number];
export type BasemapFeature = { kind: Layer; name: string | null; path: string };
export type MapLabel = { name: string; x: number; y: number };
export const mapLabelWidth = (name: string) => name.length * 12 + 10;

export function offlineBounds(center: Coordinate, { width, height }: MapFrame, scale: number) {
  const degree = projectLocal(center, { lat: center.lat + 1, lon: center.lon + 1 });
  const lon = width / (2 * scale * Math.max(1, degree.x));
  const lat = height / (2 * scale * degree.y);
  return { west: center.lon - lon, east: center.lon + lon, south: center.lat - lat, north: center.lat + lat };
}

export function offlineLayers(features: readonly BasemapFeature[], center: Coordinate, { width, height }: MapFrame, scale: number) {
  const paths = { green: '', water: '', stream: '', local: '', road: '' };
  const labels: MapLabel[] = [];
  for (const { kind, name, path } of features) {
    for (const part of path.split(';')) {
      const vertices = part.split(' ').map(Number);
      let lon = 0, lat = 0, segment = '';
      for (let i = 0; i < vertices.length; i += 2) {
        lon += vertices[i];
        lat += vertices[i + 1];
        const point = projectLocal(center, { lat: lat / 10000, lon: lon / 10000 });
        const x = width / 2 + point.x * scale;
        const y = height / 2 - point.y * scale;
        if (kind === 'place') {
          if (name) labels.push({ name, x, y });
        } else segment += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      }
      if (kind !== 'place') paths[kind] += segment + (kind === 'green' || kind === 'water' ? 'Z' : '');
    }
  }
  return { paths, labels };
}

export function visibleLabels(candidates: readonly MapLabel[], { width, height }: MapFrame,
  markers: readonly { x: number; y: number }[]) {
  const labels: MapLabel[] = [];
  const taken = markers.map(({ x, y }) => ({ left: x - 24, right: x + 24, top: y - 21, bottom: y + 27 }));
  for (const label of candidates) {
    const half = mapLabelWidth(label.name) / 2;
    const box = { left: label.x - half, right: label.x + half, top: label.y - 9, bottom: label.y + 9 };
    if (box.left < 5 || box.right > width - 5 || box.top < 5 || box.bottom > height - 5) continue;
    if (taken.some(other => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top)) continue;
    labels.push(label);
    taken.push(box);
    if (labels.length === 20) break;
  }
  return labels;
}
