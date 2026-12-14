import { bearingDegrees, haversineKm, nearestOnSegment, type Coordinate } from '@/geo/nearby';

export type Projection = { nearestM: number; alongM: number; bearing: number };

/** Union of observed forward segments. Revisiting one part of a course after an
 * outage must never count as covering the missing part. */
export class ForwardCoverage {
  private ranges: [number, number][] = [];
  fraction = 0;

  get segments(): readonly (readonly [number, number])[] { return this.ranges; }

  add(start: number, end: number) {
    if (end <= start) return;
    let i = 0;
    while (i < this.ranges.length && this.ranges[i][1] < start) i++;
    let j = i;
    while (j < this.ranges.length && this.ranges[j][0] <= end) {
      const [left, right] = this.ranges[j++];
      this.fraction -= right - left;
      start = Math.min(left, start);
      end = Math.max(right, end);
    }
    // Already published HUD snapshots keep their own set of ranges.
    this.ranges = [...this.ranges.slice(0, i), [start, end], ...this.ranges.slice(j)];
    this.fraction += end - start;
  }
}

export class DriveRoute {
  private readonly cumulative = [0];
  readonly lengthM: number;

  constructor(readonly points: readonly Coordinate[], readonly exit: Coordinate | null) {
    for (let i = 1; i < points.length; i++) {
      this.cumulative.push(this.cumulative[i - 1] + haversineKm(points[i - 1], points[i]) * 1000);
    }
    this.lengthM = this.cumulative[this.cumulative.length - 1];
  }

  project(point: Coordinate, nearby?: Projection[]) {
    let nearestM = Infinity;
    let alongM = 0;
    for (let i = 1; i < this.points.length; i++) {
      const start = this.points[i - 1];
      const foot = nearestOnSegment(point, start, this.points[i]);
      const separation = haversineKm(point, foot) * 1000;
      if (nearby && separation <= 30) {
        const bearing = bearingDegrees(start, this.points[i]);
        if (bearing !== null) nearby.push({
          nearestM: separation, bearing, alongM: this.cumulative[i - 1] + haversineKm(start, foot) * 1000,
        });
      }
      if (separation < nearestM) {
        nearestM = separation;
        alongM = this.cumulative[i - 1] + haversineKm(start, foot) * 1000;
      }
    }
    return { nearestM, alongM };
  }

  match(point: Coordinate) {
    const { nearestM, alongM } = this.project(point);
    // Two 15 m accuracy radii permit a small mismatch with the catalog line.
    return this.lengthM > 0 && nearestM <= 30 ? Math.min(1, alongM / this.lengthM) : null;
  }
}
