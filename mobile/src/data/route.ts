/**
 * Route geometry in generated/winding.json is stored as `routeE6Delta`: a flat array of integer
 * microdegree deltas [dLon0, dLat0, dLon1, dLat1, ...]. This mirrors `decode_route` in
 * tools/build_app_data.py, and both decode back to the kit's coordinates exactly.
 */
export type LonLat = [lon: number, lat: number];

export function decodeRoute(flat: readonly number[]): LonLat[] {
  if (flat.length % 2 !== 0) {
    throw new Error(`routeE6Delta length must be even, got ${flat.length}`);
  }
  const coords: LonLat[] = [];
  let lon = 0;
  let lat = 0;
  for (let i = 0; i < flat.length; i += 2) {
    lon += flat[i];
    lat += flat[i + 1];
    coords.push([lon / 1e6, lat / 1e6]);
  }
  return coords;
}
