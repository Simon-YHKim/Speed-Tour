// Sun position on the device: no network, no API key. NOAA general solar position
// equations (Meeus-based), accurate to about a minute for event times at mid latitudes.
// Event times come from scanning the elevation curve and bisecting each crossing, so the
// same code handles sunrise, sunset, twilight and golden hour, and polar days return null.

export type LatLon = { lat: number; lon: number };

/** Sun elevation thresholds in degrees. */
export const HORIZON = -0.833; // sunrise/sunset: upper limb on the horizon with refraction
export const CIVIL_DUSK = -6; // civil twilight ends; it is dark without lights
export const GOLDEN_HOUR = 6; // warm low light between +6° and sunset (and sunrise to +6°)

export type SunPhase = 'night' | 'dawn' | 'morningGolden' | 'day' | 'eveningGolden' | 'dusk';
export type SunEventKind = 'sunrise' | 'goldenEnd' | 'goldenStart' | 'sunset' | 'dark';
export type SunState = {
  phase: SunPhase;
  elevation: number;
  /** The next event that ends the current phase. */
  next: { kind: SunEventKind; at: number } | null;
  /** The next sunset, if the sun sets within the search window. */
  sunset: number | null;
};

const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
const STEP_MS = 10 * 60_000;
const WINDOW_MS = 36 * 60 * 60_000;
/** Within this many degrees of a threshold, a 10-minute step is rescanned minute by minute. */
const GRAZE_DEG = 0.05;
const GRAZE_STEP_MS = 60_000;

function solar(ms: number) {
  const t = (ms / DAY_MS + 2440587.5 - 2451545) / 36525;
  const l0 = (280.46646 + t * (36000.76983 + 0.0003032 * t)) % 360;
  const m = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const c = Math.sin(m * RAD) * (1.914602 - t * (0.004817 + 0.000014 * t))
    + Math.sin(2 * m * RAD) * (0.019993 - 0.000101 * t) + Math.sin(3 * m * RAD) * 0.000289;
  const omega = 125.04 - 1934.136 * t;
  const lambda = l0 + c - 0.00569 - 0.00478 * Math.sin(omega * RAD);
  const eps0 = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(omega * RAD);
  const declination = Math.asin(Math.sin(eps * RAD) * Math.sin(lambda * RAD));
  const y = Math.tan((eps / 2) * RAD) ** 2;
  const equationOfTime = 4 / RAD * (y * Math.sin(2 * l0 * RAD) - 2 * e * Math.sin(m * RAD)
    + 4 * e * y * Math.sin(m * RAD) * Math.cos(2 * l0 * RAD)
    - 0.5 * y * y * Math.sin(4 * l0 * RAD) - 1.25 * e * e * Math.sin(2 * m * RAD));
  return { declination, equationOfTime };
}

/** Sun elevation in degrees above the horizon (without refraction) at `ms` (UTC epoch). */
export function solarElevation({ lat, lon }: LatLon, ms: number) {
  const { declination, equationOfTime } = solar(ms);
  const utcMinutes = ((ms % DAY_MS) + DAY_MS) % DAY_MS / 60_000;
  const trueSolarMinutes = utcMinutes + equationOfTime + 4 * lon;
  const hourAngle = (trueSolarMinutes / 4 - 180) * RAD;
  const cosZenith = Math.sin(lat * RAD) * Math.sin(declination)
    + Math.cos(lat * RAD) * Math.cos(declination) * Math.cos(hourAngle);
  return 90 - Math.acos(Math.min(1, Math.max(-1, cosZenith))) / RAD;
}

/** First time after `from` when the elevation passes `threshold` going up ('rising') or down. */
export function nextCrossing(at: LatLon, from: number, threshold: number, direction: 'rising' | 'setting') {
  const above = (ms: number) => solarElevation(at, ms) >= threshold;
  const crossing = (low: number, high: number, isAbove: boolean) => {
    while (high - low > 5_000) {
      const mid = (low + high) / 2;
      if (above(mid) === isAbove) high = mid; else low = mid;
    }
    return Math.round(high);
  };
  let previous = from;
  let before = solarElevation(at, from);
  for (let ms = from + STEP_MS; ms <= from + WINDOW_MS; ms += STEP_MS) {
    const after = solarElevation(at, ms);
    // Near the poles the sun can graze the threshold and turn back inside one step: look closer there.
    const grazing = (before >= threshold) === (after >= threshold)
      && Math.min(Math.abs(before - threshold), Math.abs(after - threshold)) < GRAZE_DEG;
    let low = previous;
    let lowAbove = before >= threshold;
    for (let point = grazing ? previous + GRAZE_STEP_MS : ms; point <= ms; point += grazing ? GRAZE_STEP_MS : STEP_MS) {
      const pointAbove = point === ms ? after >= threshold : above(point);
      if (pointAbove !== lowAbove && pointAbove === (direction === 'rising')) return crossing(low, point, pointAbove);
      low = point;
      lowAbove = pointAbove;
    }
    previous = ms;
    before = after;
  }
  return null;
}

/** Where the sun is now and which event comes next, for a place and a time. */
export function sunState(at: LatLon, now: number): SunState {
  const elevation = solarElevation(at, now);
  const rising = solarElevation(at, now + 60_000) > elevation;
  // A phase ends at whichever edge of its band the sun reaches first. At mid latitudes that is the
  // edge it is heading for; near the poles the sun can turn around inside a band.
  const first = (...edges: [SunEventKind, number, 'rising' | 'setting'][]) => {
    let best: SunState['next'] = null;
    for (const [kind, threshold, direction] of edges) {
      const time = nextCrossing(at, now, threshold, direction);
      if (time !== null && (!best || time < best.at)) best = { kind, at: time };
    }
    return best;
  };
  const sunset = nextCrossing(at, now, HORIZON, 'setting');
  if (elevation >= GOLDEN_HOUR) return { phase: 'day', elevation, next: first(['goldenStart', GOLDEN_HOUR, 'setting']), sunset };
  if (elevation >= HORIZON) {
    const next = first(['goldenEnd', GOLDEN_HOUR, 'rising'], ['sunset', HORIZON, 'setting']);
    return { phase: rising ? 'morningGolden' : 'eveningGolden', elevation, next, sunset };
  }
  if (elevation >= CIVIL_DUSK) {
    const next = first(['sunrise', HORIZON, 'rising'], ['dark', CIVIL_DUSK, 'setting']);
    return { phase: rising ? 'dawn' : 'dusk', elevation, next, sunset };
  }
  return { phase: 'night', elevation, next: first(['sunrise', HORIZON, 'rising']), sunset };
}
