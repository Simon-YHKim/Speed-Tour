import basemap from '@/data/generated/basemap.json';
import { projectLocal, type Coordinate } from '@/geo/nearby';

import type { MapFrame } from './missions';

const cells: Record<string, readonly number[] | undefined> = basemap.cells;

export function roadPath(center: Coordinate, { width, height }: MapFrame, scale: number) {
  const halfWidth = width / 2, halfHeight = height / 2;
  const grid = basemap.grid;
  const latReach = halfHeight / (scale * 111) + 0.01;
  const lonReach = halfWidth / (scale * 111 * Math.max(0.01, Math.cos(center.lat * Math.PI / 180))) + 0.01;
  const indices = new Set<number>();
  for (let y = Math.floor((center.lat - latReach) / grid); y <= Math.floor((center.lat + latReach) / grid); y++) {
    for (let x = Math.floor((center.lon - lonReach) / grid); x <= Math.floor((center.lon + lonReach) / grid); x++) {
      const half = 180 / grid;
      const wrapped = (x + 3 * half) % (2 * half) - half;
      cells[`${wrapped},${y}`]?.forEach(index => indices.add(index));
    }
  }

  let path = '';
  for (const index of indices) {
    const vertices = basemap.lines[index].split(' ').map(Number);
    let lon = 0, lat = 0;
    let previous: { x: number; y: number } | null = null;
    let penDown = false;
    for (let i = 0; i < vertices.length; i += 2) {
      lon += vertices[i];
      lat += vertices[i + 1];
      const delta = projectLocal(center, { lat: lat / 1000, lon: lon / 1000 });
      const point = { x: halfWidth + delta.x * scale, y: halfHeight - delta.y * scale };
      if (previous && Math.max(point.x, previous.x) >= 0 && Math.min(point.x, previous.x) <= width &&
          Math.max(point.y, previous.y) >= 0 && Math.min(point.y, previous.y) <= height &&
          Math.abs(point.x - previous.x) < 1800 * scale) {
        if (!penDown) path += `M${previous.x.toFixed(1)},${previous.y.toFixed(1)}`;
        path += `L${point.x.toFixed(1)},${point.y.toFixed(1)}`;
        penDown = true;
      } else penDown = false;
      previous = point;
    }
  }
  return path;
}
