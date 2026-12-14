import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createItsProvider, parseItsTraffic, trafficCourses, UpstreamError } from './its-provider.mjs';
import { createTrafficRelay, openTrafficState } from './traffic-relay.mjs';

const randomHex = bytes => randomBytes(bytes).toString('hex');

async function harness(t, options) {
  const server = createTrafficRelay(options);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`;
  t.after(() => new Promise(resolve => server.close(resolve)));
  return {
    pair: (code, deviceToken) => fetch(url + '/v1/device/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, deviceToken }),
    }),
    traffic: (id, deviceToken) => fetch(url + '/v1/traffic/' + id, {
      headers: deviceToken ? { Authorization: 'Bearer ' + deviceToken } : {},
    }),
  };
}

test('only one device can pair, a lost registration response can be retried, and coordinates are refused', async t => {
  const db = openTrafficState(':memory:');
  t.after(() => db.close());
  const code = randomHex(16), owner = randomHex(32), other = randomHex(32);
  let calls = 0;
  const courses = trafficCourses();
  const { pair, traffic } = await harness(t, { db, pairingCode: code, courses, queryIts: async course => {
    assert.equal(course, courses.get('SS1'));
    calls++;
    return [];
  } });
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
  db.exec('UPDATE devices SET active = 0');
  assert.equal((await traffic('SS1', owner)).status, 401);
  assert.equal((await pair(code, owner)).status, 409);
  assert.equal(calls, 1);
});

test('deduplicates concurrent requests and limits upstream calls across a restart and a KST month change', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'speed-tour-its-'));
  const file = join(directory, 'relay.sqlite');
  const db = openTrafficState(file);
  const restarted = openTrafficState(file);
  t.after(() => {
    restarted.close();
    db.close();
    rmSync(file, { force: true });
    rmdirSync(directory);
  });
  const code = randomHex(16), credential = randomHex(32);
  let now = Date.parse('2026-12-31T14:59:00Z');
  let calls = 0;
  const options = { db, pairingCode: code, courses: trafficCourses(), monthlyLimit: 1,
    clock: () => now, queryIts: async () => { calls++; await new Promise(resolve => setTimeout(resolve, 40)); return []; } };
  const first = await harness(t, options);
  assert.equal((await first.pair(code, credential)).status, 200);
  assert.deepEqual((await Promise.all([first.traffic('SS1', credential), first.traffic('SS1', credential)])).map(r => r.status), [200, 200]);
  assert.equal((await first.traffic('SS1', credential)).status, 200);
  assert.equal(calls, 1);
  const second = await harness(t, { ...options, db: restarted });
  assert.equal((await second.traffic('SS1', credential)).status, 429);
  now += 60_000;
  assert.equal((await second.traffic('SS1', credential)).status, 200);
  assert.equal(calls, 2);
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
    assert.equal(request.searchParams.get('apiKey'), key);
    assert.equal(Number(request.searchParams.get('minX')), course.box.minX);
    assert.equal(options.redirect, 'error');
    return Response.json(response);
  };
  assert.deepEqual(await createItsProvider(key, fetcher)(course), [{ linkId: link, speedKmh: 42.5, createdAt: '20261209112316' }]);
  assert.throws(() => parseItsTraffic({ header: { resultCode: 4001 } }, course.linkIds), err => err instanceof UpstreamError && err.kind === 'quota');
  assert.throws(() => parseItsTraffic({ header: { resultCode: 4005 } }, course.linkIds), err => err instanceof UpstreamError && err.kind === 'upstream');
  assert.throws(() => parseItsTraffic({}, course.linkIds), err => err instanceof UpstreamError && err.kind === 'bad_response');
});
