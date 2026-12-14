import road from '../mobile/src/data/generated/road.json' with { type: 'json' };
import winding from '../mobile/src/data/generated/winding.json' with { type: 'json' };

const UPSTREAM_TIMEOUT = 8_000;

/** Course ID → the ITS query box (route bounds padded by 0.002°) and the node-link IDs on the course. */
export function trafficCourses(windingData = winding, roadData = road) {
  return new Map(windingData.venues.flatMap(venue => {
    const links = roadData.courses[venue.id]?.links;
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

/** Works on Node.js 24 and Cloudflare Workers: both have fetch and AbortController. */
export function createItsProvider(apiKey, fetcher = fetch, timeout = UPSTREAM_TIMEOUT) {
  // A key piped into `wrangler secret put` can carry a trailing newline.
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (!key) throw new Error('Set ITS_API_KEY');
  return async ({ box, linkIds }) => {
    const query = new URLSearchParams({ apiKey: key, type: 'all', getType: 'json' });
    for (const [name, value] of Object.entries(box)) query.set(name, String(value));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      let response;
      try {
        response = await fetcher(`https://openapi.its.go.kr:9443/trafficInfo?${query}`, {
          // 'manual' hands a redirect back as a 3xx, which fails below. workerd rejects 'error' unless the
          // fetch_redirect_error flag is on (checked 2026-12-14 with compatibility date 2026-12-01).
          signal: controller.signal, redirect: 'manual', headers: { Accept: 'application/json' },
        });
      } catch {
        throw new UpstreamError(controller.signal.aborted ? 'timeout' : 'upstream');
      }
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        throw new UpstreamError(response.status === 429 ? 'quota' : 'upstream');
      }
      let body;
      try {
        body = await response.json();
      } catch {
        throw new UpstreamError(controller.signal.aborted ? 'timeout' : 'bad_response');
      }
      return parseItsTraffic(body, linkIds);
    } finally {
      clearTimeout(timer);
    }
  };
}
