import { readFileSync } from 'node:fs';

const data = name => JSON.parse(readFileSync(new URL(`../mobile/src/data/generated/${name}.json`, import.meta.url), 'utf8'));

export function trafficCourses(winding = data('winding'), road = data('road')) {
  return new Map(winding.venues.flatMap(venue => {
    const links = road.courses[venue.id]?.links;
    if (!links?.length || venue.routeE6Delta.length < 4) return [];
    let lon = 0, lat = 0;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < venue.routeE6Delta.length; i += 2) {
      lon += venue.routeE6Delta[i];
      lat += venue.routeE6Delta[i + 1];
      minX = Math.min(minX, lon);
      minY = Math.min(minY, lat);
      maxX = Math.max(maxX, lon);
      maxY = Math.max(maxY, lat);
    }
    const pad = 2000;
    return [[venue.id, {
      box: { minX: (minX - pad) / 1e6, minY: (minY - pad) / 1e6, maxX: (maxX + pad) / 1e6, maxY: (maxY + pad) / 1e6 },
      linkIds: new Set(links.map(link => link[3])),
    }]];
  }));
}

export class UpstreamError extends Error {
  constructor(kind) {
    super(kind);
    this.kind = kind;
  }
}

export function parseItsTraffic(body, linkIds) {
  const result = body?.header?.resultCode ?? body?.resultCode;
  if (result != null && !/^0+$/.test(String(result))) {
    throw new UpstreamError(String(result) === '4001' ? 'quota' : 'upstream');
  }
  const items = body?.body?.items ?? body?.items;
  if (!Array.isArray(items)) throw new UpstreamError('bad_response');
  return items.flatMap(item => {
    const linkId = String(item?.linkId ?? '').trim();
    const raw = item?.speed;
    const speedKmh = typeof raw === 'number' || (typeof raw === 'string' && raw.trim()) ? Number(raw) : NaN;
    if (!linkIds.has(linkId) || !Number.isFinite(speedKmh) || speedKmh < 0) return [];
    const date = String(item?.createdDate ?? '');
    return [{ linkId, speedKmh, createdAt: /^\d{12,14}$/.test(date) ? date : null }];
  });
}

export function createItsProvider(apiKey, fetcher = fetch) {
  if (!apiKey?.trim()) throw new Error('Set ITS_API_KEY in the server environment');
  return async ({ box, linkIds }) => {
    const query = new URLSearchParams({ apiKey, type: 'all', getType: 'json' });
    for (const [name, value] of Object.entries(box)) query.set(name, String(value));
    let response;
    try {
      response = await fetcher(`https://openapi.its.go.kr:9443/trafficInfo?${query}`, {
        signal: AbortSignal.timeout(8_000), redirect: 'error', headers: { Accept: 'application/json' },
      });
    } catch (error) {
      throw new UpstreamError(error?.name === 'TimeoutError' ? 'timeout' : 'upstream');
    }
    if (response.status === 429) throw new UpstreamError('quota');
    if (!response.ok) throw new UpstreamError('upstream');
    const body = await response.json().catch(error => {
      throw new UpstreamError(error?.name === 'TimeoutError' ? 'timeout' : 'bad_response');
    });
    return parseItsTraffic(body, linkIds);
  };
}
