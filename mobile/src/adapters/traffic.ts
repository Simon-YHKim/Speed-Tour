import * as SecureStore from 'expo-secure-store';

import type { Coordinate } from '@/geo/nearby';
import type { LinkSpeed } from '@/domain/road/traffic';

/**
 * Live link speeds from the 국가교통정보센터 (ITS) open API, asked for the course's bounding box only.
 * The API key is the user's own: it is typed into Settings and kept encrypted in SecureStore. The app keeps
 * Android's full backup (journals included), so SecureStore's plugin backup rules are off; an entry restored
 * on another phone cannot be decrypted and reads as no key. It is never bundled, logged or put in an error.
 */
const endpoint = 'https://openapi.its.go.kr:9443/trafficInfo';
const keyName = 'road.itsKey';
const timeoutMs = 10_000;
/** The feed refreshes about every 5 minutes; a development key allows 100 calls a month, an operating key 1,000. */
const reuseMs = 5 * 60_000;
const padDeg = 0.002;

export type TrafficErrorKind = 'no_key' | 'offline' | 'timeout' | 'quota' | 'rejected' | 'bad_response';
export class TrafficError extends Error {
  constructor(readonly kind: TrafficErrorKind, readonly code?: string) {
    super(`traffic ${kind}${code ? ` ${code}` : ''}`);
  }
}

export async function readTrafficKey() {
  try {
    return (await SecureStore.getItemAsync(keyName)) || null;
  } catch {
    // Restored from another phone's backup: the keystore key is gone, so ask for the key again.
    await SecureStore.deleteItemAsync(keyName).catch(() => undefined);
    return null;
  }
}

export async function writeTrafficKey(key: string) {
  const clean = key.trim();
  if (!clean) await SecureStore.deleteItemAsync(keyName);
  else await SecureStore.setItemAsync(keyName, clean);
  recent.clear();
}

export function courseBox(route: readonly Coordinate[]) {
  const lats = route.map(p => p.lat), lons = route.map(p => p.lon);
  const round = (value: number) => Math.round(value * 1e6) / 1e6;
  return {
    minX: round(Math.min(...lons) - padDeg), maxX: round(Math.max(...lons) + padDeg),
    minY: round(Math.min(...lats) - padDeg), maxY: round(Math.max(...lats) + padDeg),
  };
}

const recent = new Map<string, { at: number; speeds: LinkSpeed[] }>();
/** A second tap while a request is out joins it instead of spending another call of the monthly quota. */
const inFlight = new Map<string, Promise<LinkSpeed[]>>();

export async function fetchLinkSpeeds(route: readonly Coordinate[], now = Date.now()): Promise<LinkSpeed[]> {
  if (route.length < 2) return [];
  const key = await readTrafficKey();
  if (!key) throw new TrafficError('no_key');
  const box = courseBox(route);
  const cacheKey = `${box.minX},${box.minY},${box.maxX},${box.maxY}`;
  const cached = recent.get(cacheKey);
  if (cached && now - cached.at < reuseMs) return cached.speeds;
  const pending = inFlight.get(cacheKey);
  if (pending) return pending;
  const request = requestLinkSpeeds(key, box)
    .then(speeds => { recent.set(cacheKey, { at: now, speeds }); return speeds; })
    .finally(() => inFlight.delete(cacheKey));
  inFlight.set(cacheKey, request);
  return request;
}

async function requestLinkSpeeds(key: string, box: ReturnType<typeof courseBox>): Promise<LinkSpeed[]> {
  const query = new URLSearchParams({
    apiKey: key, type: 'all', getType: 'json',
    minX: String(box.minX), maxX: String(box.maxX), minY: String(box.minY), maxY: String(box.maxY),
  });
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${endpoint}?${query}`, { headers: { Accept: 'application/json' }, signal: controller.signal });
  } catch {
    throw new TrafficError(timedOut ? 'timeout' : 'offline');
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) throw new TrafficError('rejected', String(response.status));
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new TrafficError('bad_response');
  }
  return parseLinkSpeeds(body);
}

/**
 * The documented fields are resultCode, resultMsg, linkId, speed (km/h) and createdDate. The JSON wrapper
 * around the list is not documented, so the list is found wherever objects carrying a linkId sit.
 */
export function parseLinkSpeeds(body: unknown): LinkSpeed[] {
  const items: Record<string, unknown>[] = [];
  let resultCode: string | null = null;
  const walk = (value: unknown, depth: number) => {
    if (depth > 6 || value === null || typeof value !== 'object') return;
    if (Array.isArray(value)) { value.forEach(v => walk(v, depth + 1)); return; }
    const record = value as Record<string, unknown>;
    if (resultCode === null && record.resultCode != null) resultCode = String(record.resultCode);
    if (record.linkId != null) { items.push(record); return; }
    Object.values(record).forEach(v => walk(v, depth + 1));
  };
  walk(body, 0);
  if (items.length === 0 && resultCode !== null && !/^0+$/.test(resultCode)) {
    throw new TrafficError(resultCode === '4001' ? 'quota' : 'rejected', resultCode);
  }
  // Neither readings nor a result code: not the traffic feed (a gateway page, say), so do not report "no traffic".
  if (items.length === 0 && resultCode === null) throw new TrafficError('bad_response');
  return items.flatMap(item => {
    // Number(null) and Number('') are 0, which would read as a standstill.
    const raw = item.speed;
    const speed = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : NaN;
    if (!Number.isFinite(speed) || speed < 0) return [];
    return [{
      linkId: String(item.linkId).trim(), speedKmh: speed,
      createdAt: item.createdDate == null ? null : String(item.createdDate),
    }];
  });
}

/** Test hook: forget reused readings. */
export function clearTrafficCache() {
  recent.clear();
}
