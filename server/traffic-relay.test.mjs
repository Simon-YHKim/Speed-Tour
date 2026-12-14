import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createItsProvider, parseItsTraffic, trafficCourses, UpstreamError } from './its-provider.mjs';
import { openLocalDatabase } from './local-d1.mjs';
import { createSqlStore, createTrafficRelay } from './traffic-relay.mjs';
import worker from './worker.mjs';

const randomHex = bytes => randomBytes(bytes).toString('hex');
const origin = 'https://relay.test';

function client(handle) {
  return {
    pair: (code, deviceToken) => handle(new Request(origin + '/v1/device/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, deviceToken }),
    })),
    traffic: (id, deviceToken) => handle(new Request(origin + '/v1/traffic/' + id, {
      headers: deviceToken ? { Authorization: 'Bearer ' + deviceToken } : {},
    })),
  };
}

function relayOn(db, options) {
  return client(createTrafficRelay({ store: createSqlStore(db), courses: trafficCourses(), ...options }).handle);
}

test('only one device can pair, a lost registration response can be retried, and coordinates are refused', async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  const code = randomHex(16), owner = randomHex(32), other = randomHex(32);
  let calls = 0;
  const courses = trafficCourses();
  const { pair, traffic } = client(createTrafficRelay({ store: createSqlStore(db), pairingCode: code, courses, queryIts: async course => {
    assert.deepEqual(course, courses.get('SS1'));
    calls++;
    return [];
  } }).handle);
  assert.equal((await traffic('SS1', owner)).status, 401);
  assert.equal((await pair(randomHex(16), owner)).status, 401);
  assert.equal((await pair(code, owner)).status, 200);
  assert.equal((await pair(code, owner)).status, 200);
  assert.equal((await pair(code, other)).status, 409);
  assert.equal((await traffic('SS1', other)).status, 401);
  assert.equal((await traffic('ZZ1', owner)).status, 404);
  assert.equal((await traffic('SS1?lat=38', owner)).status, 404);
  assert.equal((await traffic('SS1', owner)).status, 200);
  assert.equal(calls, 1);
  // A new pairing code cannot add a second device while one is active.
  const code2 = randomHex(16);
  const next = relayOn(db, { pairingCode: code2, queryIts: async () => [] });
  assert.equal((await next.pair(code2, other)).status, 409);
  db.exec('UPDATE devices SET active = 0');
  assert.equal((await traffic('SS1', owner)).status, 401);
  assert.equal((await pair(code, owner)).status, 409);
  // After the old device is revoked, the new code registers the new device.
  assert.equal((await next.pair(code2, other)).status, 200);
  assert.equal((await next.traffic('SS1', other)).status, 200);
  assert.equal((await next.traffic('SS1', owner)).status, 401);
  assert.equal(calls, 1);
});

test('rejects oversized and malformed registrations', async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  const { handle } = createTrafficRelay({ store: createSqlStore(db), pairingCode: randomHex(16), courses: trafficCourses(),
    queryIts: async () => [] });
  const post = body => handle(new Request(origin + '/v1/device/register', { method: 'POST', body }));
  assert.equal((await post('x'.repeat(2048))).status, 413);
  assert.equal((await handle(new Request(origin + '/v1/device/register', {
    method: 'POST', headers: { 'Content-Length': '2048' }, body: '{}',
  }))).status, 413);
  const chunks = new ReadableStream({ start(controller) {
    for (let i = 0; i < 4; i++) controller.enqueue(new TextEncoder().encode('가'.repeat(100)));
    controller.close();
  } });
  assert.equal((await handle(new Request(origin + '/v1/device/register', { method: 'POST', body: chunks, duplex: 'half' }))).status, 413);
  assert.equal((await post('{')).status, 400);
  assert.equal((await post(JSON.stringify({ code: 'A'.repeat(32), deviceToken: randomHex(32) }))).status, 401);
  assert.equal((await handle(new Request(origin + '/v1/device/register'))).status, 404);
});

test('reuses a course for 5 minutes and limits upstream calls across instances and a KST month change', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'speed-tour-its-'));
  const file = join(directory, 'relay.sqlite');
  const db = openLocalDatabase(file);
  const restarted = openLocalDatabase(file);
  t.after(() => {
    restarted.close();
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const code = randomHex(16), credential = randomHex(32);
  let now = Date.parse('2026-12-31T14:50:00Z');
  let calls = 0;
  const [, courseB, courseC] = trafficCourses().keys();
  const options = { pairingCode: code, monthlyLimit: 2, clock: () => now,
    queryIts: async () => { calls++; return [{ linkId: '2650024100', speedKmh: 64, createdAt: '20261231235000' }]; } };
  const first = relayOn(db, options);
  assert.equal((await first.pair(code, credential)).status, 200);
  const response = await first.traffic('SS1', credential);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual((await response.json()).readings, [{ linkId: '2650024100', speedKmh: 64, createdAt: '20261231235000' }]);
  // Another Worker instance on the same database reuses the course within 5 minutes.
  const second = relayOn(restarted, options);
  const cached = await second.traffic('SS1', credential);
  assert.equal(cached.status, 200);
  assert.deepEqual((await cached.json()).readings, [{ linkId: '2650024100', speedKmh: 64, createdAt: '20261231235000' }]);
  assert.equal(calls, 1);
  assert.equal((await second.traffic(courseB, credential)).status, 200); // the month's second call
  assert.equal((await second.traffic(courseC, credential)).status, 429);
  now += 6 * 60_000; // 23:56 KST, the cache is stale and the month is spent
  assert.equal((await second.traffic('SS1', credential)).status, 429);
  now += 5 * 60_000; // 00:01 KST on 1 January
  assert.equal((await second.traffic('SS1', credential)).status, 200);
  assert.equal(calls, 3);
});

test('the Worker entry answers 503 without its secrets and relays with them', async t => {
  const db = openLocalDatabase(':memory:');
  const realFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
    db.close();
  });
  const unconfigured = await worker.fetch(new Request(origin + '/v1/traffic/SS1'), { DB: db });
  assert.equal(unconfigured.status, 503);
  assert.deepEqual(await unconfigured.json(), { error: 'unavailable' });
  const noDatabase = await worker.fetch(new Request(origin + '/v1/traffic/SS1'),
    { ITS_API_KEY: randomHex(16), ITS_DEVICE_PAIRING_CODE: randomHex(16) });
  assert.equal(noDatabase.status, 503);

  const key = randomHex(16), code = randomHex(16), credential = randomHex(32);
  const link = [...trafficCourses().get('SS1').linkIds][0];
  globalThis.fetch = async address => {
    assert.equal(new URL(address).searchParams.get('apiKey'), key);
    return Response.json({ header: { resultCode: 0 }, body: { items: [{ linkId: link, speed: '39.5' }] } });
  };
  const env = { DB: db, ITS_API_KEY: key + '\n', ITS_DEVICE_PAIRING_CODE: code + '\n', ITS_MONTHLY_LIMIT: '100' };
  const { pair, traffic } = client(request => worker.fetch(request, env));
  assert.equal((await pair(code, credential)).status, 200);
  const response = await traffic('SS1', credential);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).readings, [{ linkId: link, speedKmh: 39.5, createdAt: null }]);
  // Bindings are read per request: another database has no registered device.
  const other = openLocalDatabase(':memory:');
  t.after(() => other.close());
  const elsewhere = await worker.fetch(new Request(origin + '/v1/traffic/SS1', {
    headers: { Authorization: 'Bearer ' + credential } }), { ...env, DB: other });
  assert.equal(elsewhere.status, 401);
});

test('uses the pinned course bounds and emits only its validated ITS readings', async () => {
  const course = trafficCourses().get('SS1');
  const [link] = course.linkIds;
  const response = { header: { resultCode: 0 }, body: { items: [
    { linkId: link, speed: '42.5', createdDate: '20261209112316' },
    { linkId: '0000000000', speed: 60 }, { linkId: link, speed: '' },
  ] } };
  const key = randomHex(16);
  const fetcher = async (address, options) => {
    const request = new URL(address);
    assert.equal(request.hostname, 'openapi.its.go.kr');
    assert.equal(request.port, '9443');
    assert.equal(request.searchParams.get('apiKey'), key);
    assert.equal(Number(request.searchParams.get('minX')), course.box.minX);
    assert.equal(options.redirect, 'manual');
    return Response.json(response);
  };
  assert.deepEqual(await createItsProvider(` ${key}\n`, fetcher)(course), [{ linkId: link, speedKmh: 42.5, createdAt: '20261209112316' }]);
  await assert.rejects(createItsProvider(key, async () => { throw new TypeError('network'); })(course),
    err => err instanceof UpstreamError && err.kind === 'upstream');
  await assert.rejects(createItsProvider(key, async () => new Response('busy', { status: 429 }))(course),
    err => err instanceof UpstreamError && err.kind === 'quota');
  await assert.rejects(createItsProvider(key, async () => new Response(null, { status: 302, headers: { Location: 'https://elsewhere.test/' } }))(course),
    err => err instanceof UpstreamError && err.kind === 'upstream');
  await assert.rejects(createItsProvider(key, async () => new Response('<xml/>', { status: 200 }))(course),
    err => err instanceof UpstreamError && err.kind === 'bad_response');
  await assert.rejects(createItsProvider(key, (address, options) => new Promise((resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  }), 20)(course), err => err instanceof UpstreamError && err.kind === 'timeout');
  assert.throws(() => createItsProvider('  '), /ITS_API_KEY/);
  assert.throws(() => parseItsTraffic({ header: { resultCode: 4001 } }, course.linkIds), err => err instanceof UpstreamError && err.kind === 'quota');
  assert.throws(() => parseItsTraffic({ header: { resultCode: 4005 } }, course.linkIds), err => err instanceof UpstreamError && err.kind === 'upstream');
  assert.throws(() => parseItsTraffic({}, course.linkIds), err => err instanceof UpstreamError && err.kind === 'bad_response');
});
