import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';

import { UpstreamError } from './its-provider.mjs';

const FIVE_MINUTES = 300_000;
const PAIRING_CODE = /^[a-f0-9]{32}$/;
const DEVICE_CREDENTIAL = /^[a-f0-9]{64}$/;
const digest = value => createHash('sha256').update(value).digest();
const same = (value, expected) => expected != null && timingSafeEqual(digest(value), expected);

export function openTrafficState(path) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS devices (code_hash BLOB PRIMARY KEY, device_hash BLOB NOT NULL, active INTEGER NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS only_one_active_device ON devices(active) WHERE active = 1;
    CREATE TABLE IF NOT EXISTS quotas (month TEXT PRIMARY KEY, calls INTEGER NOT NULL);
  `);
  return db;
}

export function createTrafficRelay({ db, pairingCode, courses, queryIts, monthlyLimit = 100, clock = Date.now }) {
  if (!PAIRING_CODE.test(pairingCode ?? '')) throw new Error('Set ITS_DEVICE_PAIRING_CODE to 32 lowercase hex characters');
  if (!Number.isInteger(monthlyLimit) || monthlyLimit < 1 || monthlyLimit > 1000) throw new Error('Invalid ITS_MONTHLY_LIMIT');

  const pairingHash = digest(pairingCode);
  const saveDevice = db.prepare('INSERT OR IGNORE INTO devices VALUES (?, ?, 1)');
  const readDevice = db.prepare('SELECT device_hash FROM devices WHERE active = 1');
  const readPair = db.prepare('SELECT device_hash FROM devices WHERE code_hash = ? AND active = 1');
  const spend = db.prepare(`INSERT INTO quotas VALUES (?, 1) ON CONFLICT(month) DO UPDATE SET calls = calls + 1
    WHERE calls < ? RETURNING calls`);
  const cache = new Map();
  const pending = new Map();

  async function load(courseId, course) {
    const now = clock();
    const cached = cache.get(courseId);
    if (cached && now < cached.expires) return cached.readings;
    if (pending.has(courseId)) return pending.get(courseId);
    const month = new Date(now + 9 * 3600_000).toISOString().slice(0, 7);
    if (!spend.get(month, monthlyLimit)) throw new UpstreamError('quota');
    const request = Promise.resolve().then(() => queryIts(course)).then(readings => {
      cache.set(courseId, { readings, expires: clock() + FIVE_MINUTES });
      return readings;
    }).finally(() => pending.delete(courseId));
    pending.set(courseId, request);
    return request;
  }

  return createServer({ requestTimeout: 15_000, headersTimeout: 10_000, maxHeaderSize: 8_192 }, async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    try {
      if (req.method === 'POST' && req.url === '/v1/device/register') {
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 1024) {
            send(413, { error: 'invalid_request' });
            return;
          }
        }
        let input;
        try { input = JSON.parse(body); } catch { return send(400, { error: 'invalid_request' }); }
        const { code, deviceToken } = input ?? {};
        if (typeof code !== 'string' || !PAIRING_CODE.test(code) || !same(code, pairingHash) ||
            typeof deviceToken !== 'string' || !DEVICE_CREDENTIAL.test(deviceToken)) {
          return send(401, { error: 'pairing_rejected' });
        }
        // Repeating the same pair after a lost response is safe. A second device cannot claim the code.
        saveDevice.run(pairingHash, digest(deviceToken));
        return same(deviceToken, readPair.get(pairingHash)?.device_hash)
          ? send(200, { registered: true }) : send(409, { error: 'pairing_rejected' });
      }

      const route = req.method === 'GET' && /^\/v1\/traffic\/([A-Za-z0-9-]{1,64})$/.exec(req.url ?? '');
      if (!route) return send(404, { error: 'not_found' });
      const credential = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization ?? '')?.[1];
      if (!credential || !same(credential, readDevice.get()?.device_hash)) return send(401, { error: 'not_registered' });
      const course = courses.get(route[1]);
      if (!course) return send(404, { error: 'not_found' });
      return send(200, { readings: await load(route[1], course) });
    } catch (error) {
      const kind = error instanceof UpstreamError ? error.kind : 'unavailable';
      const status = kind === 'quota' ? 429 : kind === 'timeout' ? 504 : 502;
      return send(status, { error: kind });
    }
  });
}
