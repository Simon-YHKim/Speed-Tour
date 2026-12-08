import Constants from 'expo-constants';
import { AppState } from 'react-native';

import type { Coordinate } from '@/geo/nearby';

export type CourseWeather = {
  forecastAt: string;
  updatedAt: string;
  airTemperatureC: number;
  precipitationMm: number;
  precipitationHours: 1 | 6;
  symbol: string;
};

export class WeatherError extends Error {
  /** paused: the app left the screen, so the request was not sent or was cancelled (MET asks for no background fetches). */
  constructor(readonly kind: 'offline' | 'paused' | 'timeout' | 'http' | 'payload' | 'storage', readonly status?: number) {
    super(status === undefined ? kind : `${kind} ${status}`);
    this.name = 'WeatherError';
  }
}

/** The hours from the current one on, so a cached or unchanged (304) forecast still moves to the hour at hand. */
type CacheEntry = { series: CourseWeather[]; expires: number; lastModified: string | null };
const keptHours = 48;
type Period = { details?: { precipitation_amount?: unknown }; summary?: { symbol_code?: unknown } };
type SeriesEntry = {
  time?: unknown;
  data?: {
    instant?: { details?: { air_temperature?: unknown } };
    next_1_hours?: Period;
    next_6_hours?: Period;
  };
};

const endpoint = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
const inFlight = new Map<string, Promise<CourseWeather>>();

function truncate(value: number) {
  if (Math.abs(value) < 0.0001) return '0.0000';
  const [whole, fraction = ''] = String(value).split('.');
  return `${whole}.${fraction.slice(0, 4).padEnd(4, '0')}`;
}

function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function toWeather(entry: SeriesEntry, updatedAt: string): CourseWeather | null {
  const data = entry.data;
  const forecastAt = entry.time;
  const airTemperatureC = data?.instant?.details?.air_temperature;
  const period = data?.next_1_hours ?? data?.next_6_hours;
  const precipitationMm = period?.details?.precipitation_amount;
  const symbol = period?.summary?.symbol_code;
  if (!isTimestamp(forecastAt) || !isNumber(airTemperatureC) || !isNumber(precipitationMm) || precipitationMm < 0 ||
    typeof symbol !== 'string' || !symbol) return null;
  return { forecastAt, updatedAt, airTemperatureC, precipitationMm, precipitationHours: data?.next_1_hours ? 1 : 6, symbol };
}

/** The latest hour at or before now, or the first hour when all are ahead. */
function currentIndex(times: readonly number[], now: number) {
  let index = 0;
  times.forEach((time, i) => { if (time <= now) index = i; });
  return index;
}

function parseSeries(payload: unknown, now: number): CourseWeather[] {
  const properties = (payload as {
    properties?: { meta?: { updated_at?: unknown }; timeseries?: SeriesEntry[] };
  } | null)?.properties;
  const updatedAt = properties?.meta?.updated_at;
  const series = properties?.timeseries;
  if (!isTimestamp(updatedAt) || !Array.isArray(series) || series.length === 0) throw new WeatherError('payload');
  if (series.some(entry => !isTimestamp(entry?.time))) throw new WeatherError('payload');

  const sorted = [...series].sort((a, b) => Date.parse(a.time as string) - Date.parse(b.time as string));
  const start = currentIndex(sorted.map(entry => Date.parse(entry.time as string)), now);
  const current = toWeather(sorted[start], updatedAt);
  if (!current) throw new WeatherError('payload');
  const later = sorted.slice(start + 1, start + keptHours).map(entry => toWeather(entry, updatedAt));
  return [current, ...later.filter((weather): weather is CourseWeather => weather !== null)];
}

function pick(series: readonly CourseWeather[], now: number) {
  return series[currentIndex(series.map(weather => Date.parse(weather.forecastAt)), now)];
}

function isWeather(value: CourseWeather | undefined): value is CourseWeather {
  return !!value && isTimestamp(value.forecastAt) && isTimestamp(value.updatedAt) && isNumber(value.airTemperatureC) &&
    isNumber(value.precipitationMm) && [1, 6].includes(value.precipitationHours) && typeof value.symbol === 'string';
}

function parseCache(raw: string | null): CacheEntry | null {
  if (!raw) return null;
  try {
    const entry = JSON.parse(raw) as CacheEntry | null;
    return Array.isArray(entry?.series) && entry.series.length > 0 && entry.series.every(isWeather) &&
      isNumber(entry.expires) && (entry.lastModified === null || typeof entry.lastModified === 'string') ? entry : null;
  } catch {
    return null;
  }
}

async function requestForecast(query: string, cached: CacheEntry | null): Promise<CacheEntry> {
  if (AppState.currentState !== 'active') throw new WeatherError('paused');
  const controller = new AbortController();
  let paused = false;
  const onAppState = AppState.addEventListener('change', state => {
    if (state !== 'active') { paused = true; controller.abort(); }
  });
  let timedOut = false;
  const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, 10_000);
  try {
    const headers: Record<string, string> = {
      'User-Agent': `RallyRoadbook/${Constants.expoConfig?.version ?? 'unknown'} github.com/Simon-YHKim/Speed-Tour`,
    };
    if (cached?.lastModified) headers['If-Modified-Since'] = cached.lastModified;
    const response = await fetch(`${endpoint}?${query}`, { headers, signal: controller.signal });
    const expires = Date.parse(response.headers.get('Expires') ?? '') || 0;
    const lastModified = response.headers.get('Last-Modified');
    if (response.status === 304 && cached) {
      return { series: cached.series, expires, lastModified: lastModified ?? cached.lastModified };
    }
    if (!response.ok) throw new WeatherError('http', response.status);
    const payload: unknown = await response.json();
    return { series: parseSeries(payload, Date.now()), expires, lastModified };
  } catch (error) {
    if (timedOut) throw new WeatherError('timeout');
    if (paused) throw new WeatherError('paused');
    if (error instanceof WeatherError) throw error;
    throw new WeatherError(error instanceof SyntaxError ? 'payload' : 'offline');
  } finally {
    clearTimeout(timeout);
    onAppState.remove();
  }
}

async function loadWeather(query: string): Promise<CourseWeather> {
  const key = `road.weather.${query}`;
  let store: typeof import('expo-sqlite/kv-store').Storage;
  let cached: CacheEntry | null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Load SQLite only when a forecast is requested.
    store = (require('expo-sqlite/kv-store') as typeof import('expo-sqlite/kv-store')).Storage;
    cached = parseCache(await store.getItemAsync(key));
  } catch {
    throw new WeatherError('storage');
  }
  if (cached && Date.now() < cached.expires) return pick(cached.series, Date.now());

  const entry = await requestForecast(query, cached);
  // A forecast that arrived is still shown when the cache cannot be written.
  await store.setItemAsync(key, JSON.stringify(entry)).catch(() => undefined);
  return pick(entry.series, Date.now());
}

export async function fetchCourseWeather({ lat, lon }: Coordinate): Promise<CourseWeather> {
  if (!isNumber(lat) || Math.abs(lat) > 90 || !isNumber(lon) || Math.abs(lon) > 180) throw new WeatherError('payload');
  const query = `lat=${truncate(lat)}&lon=${truncate(lon)}`;
  const pending = inFlight.get(query);
  if (pending) return pending;

  const request = loadWeather(query).finally(() => inFlight.delete(query));
  inFlight.set(query, request);
  return request;
}
