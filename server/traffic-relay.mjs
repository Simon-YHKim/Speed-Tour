import { UpstreamError } from './its-provider.mjs';

const FIVE_MINUTES = 300_000;
const BODY_LIMIT = 1024;
const PAIRING_CODE = /^[a-f0-9]{32}$/;
const DEVICE_CREDENTIAL = /^[a-f0-9]{64}$/;
const encoder = new TextEncoder();

async function sha256(value) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

/** Compares two SHA-256 hex digests without stopping at the first difference. */
function sameDigest(value, expected) {
  if (typeof expected !== 'string' || value.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < value.length; i++) difference |= value.charCodeAt(i) ^ expected.charCodeAt(i);
  return difference === 0;
}

/**
 * Relay state in SQL (server/schema.sql). `db` is a Cloudflare D1 binding, or the local SQLite in
 * server/local-d1.mjs, which offers the same prepare → bind → first/run calls.
 */
export function createSqlStore(db) {
  if (typeof db?.prepare !== 'function') throw new Error('Bind the relay database as DB');
  const first = (sql, ...args) => db.prepare(sql).bind(...args).first();
  return {
    saveDevice: (codeHash, deviceHash) =>
      db.prepare('INSERT OR IGNORE INTO devices (code_hash, device_hash, active) VALUES (?, ?, 1)').bind(codeHash, deviceHash).run(),
    activeDevice: async () => (await first('SELECT device_hash FROM devices WHERE active = 1'))?.device_hash ?? null,
    pairedDevice: async codeHash =>
      (await first('SELECT device_hash FROM devices WHERE code_hash = ? AND active = 1', codeHash))?.device_hash ?? null,
    spend: async (month, limit) => (await first(`INSERT INTO quotas (month, calls) VALUES (?, 1)
      ON CONFLICT(month) DO UPDATE SET calls = calls + 1 WHERE calls < ? RETURNING calls`, month, limit)) != null,
    cached: async (courseId, now) => {
      const row = await first('SELECT readings FROM traffic_cache WHERE course_id = ? AND expires > ?', courseId, now);
      return row ? JSON.parse(row.readings) : null;
    },
    saveCache: (courseId, readings, expires) => db.prepare(`INSERT INTO traffic_cache (course_id, readings, expires) VALUES (?, ?, ?)
      ON CONFLICT(course_id) DO UPDATE SET readings = excluded.readings, expires = excluded.expires`)
      .bind(courseId, JSON.stringify(readings), expires).run(),
  };
}

async function readBody(request) {
  if (Number(request.headers.get('content-length')) > BODY_LIMIT) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > BODY_LIMIT) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

const send = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

/**
 * One registered device asks for live traffic by course ID. The ITS key stays with the relay, calls
 * are counted per KST month, and a course's readings are reused for 5 minutes.
 */
export function createTrafficRelay({ store, pairingCode, courses, queryIts, monthlyLimit = 100, clock = Date.now }) {
  const code = typeof pairingCode === 'string' ? pairingCode.trim() : '';
  if (!PAIRING_CODE.test(code)) throw new Error('Set ITS_DEVICE_PAIRING_CODE to 32 lowercase hex characters');
  if (!Number.isInteger(monthlyLimit) || monthlyLimit < 1 || monthlyLimit > 1000) throw new Error('Invalid ITS_MONTHLY_LIMIT');


  // No in-memory sharing of a request in flight: Workers do not let one request wait on another's I/O.
  // The 5-minute reuse lives in SQL, so it also holds across Worker instances and restarts.
  async function load(courseId, course) {
    const now = clock();
    const cached = await store.cached(courseId, now);
    if (cached) return cached;
    const month = new Date(now + 9 * 3600_000).toISOString().slice(0, 7);
    if (!(await store.spend(month, monthlyLimit))) throw new UpstreamError('quota');
    const readings = await queryIts(course);
    // The call is already counted; a failed cache write must not throw the readings away.
    await store.saveCache(courseId, readings, clock() + FIVE_MINUTES).catch(() => undefined);
    return readings;
  }

  async function handle(request) {
    try {
      const url = new URL(request.url);
      const path = url.pathname + url.search;
      if (request.method === 'POST' && path === '/v1/device/register') {
        const body = await readBody(request);
        if (body === null) return send(413, { error: 'invalid_request' });
        let input;
        try { input = JSON.parse(body); } catch { return send(400, { error: 'invalid_request' }); }
        const { code: offered, deviceToken } = input ?? {};
        const pairingHash = await sha256(code);
        if (typeof offered !== 'string' || !PAIRING_CODE.test(offered) || !sameDigest(await sha256(offered), pairingHash) ||
            typeof deviceToken !== 'string' || !DEVICE_CREDENTIAL.test(deviceToken)) {
          return send(401, { error: 'pairing_rejected' });
        }
        // Repeating the same pair after a lost response is safe. A second device cannot claim the code.
        const deviceHash = await sha256(deviceToken);
        await store.saveDevice(pairingHash, deviceHash);
        return sameDigest(deviceHash, await store.pairedDevice(pairingHash))
          ? send(200, { registered: true }) : send(409, { error: 'pairing_rejected' });
      }

      const route = request.method === 'GET' && /^\/v1\/traffic\/([A-Za-z0-9-]{1,64})$/.exec(path);
      if (!route) return send(404, { error: 'not_found' });
      const credential = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('authorization') ?? '')?.[1];
      if (!credential || !sameDigest(await sha256(credential), await store.activeDevice())) {
        return send(401, { error: 'not_registered' });
      }
      const course = courses.get(route[1]);
      if (!course) return send(404, { error: 'not_found' });
      return send(200, { readings: await load(route[1], course) });
    } catch (error) {
      const kind = error instanceof UpstreamError ? error.kind : 'unavailable';
      const status = kind === 'quota' ? 429 : kind === 'timeout' ? 504 : 502;
      return send(status, { error: kind });
    }
  }

  return { handle };
}
