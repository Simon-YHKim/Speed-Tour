import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createItsProvider, parseItsTraffic, trafficCourses, UpstreamError } from './its-provider.mjs';
import { openLocalDatabase } from './local-d1.mjs';
import { newInviteCode, normalizeInvite, normalizeNickname, sha256 } from './shared.mjs';
import { createSqlStore, createTrafficRelay } from './traffic-relay.mjs';
import worker from './worker.mjs';

const randomHex = bytes => randomBytes(bytes).toString('hex');
const origin = 'https://relay.test';
const DAY = 86_400_000;

async function addInvite(db, { memberId = null, now = Date.now(), days = 7 } = {}) {
  const code = newInviteCode();
  await db.prepare('INSERT INTO invites (code_hash, member_id, memo, created_at, expires_at) VALUES (?, ?, ?, ?, ?)')
    .bind(await sha256(normalizeInvite(code)), memberId, 'test', now, now + days * DAY).run();
  return code;
}

function client(handle) {
  const send = (path, method, token, body) => handle(new Request(origin + path, {
    method, headers: token ? { Authorization: 'Bearer ' + token } : {}, body: body === undefined ? undefined : JSON.stringify(body),
  }));
  return {
    join: (invite, deviceToken, nickname) => send('/v1/members', 'POST', null, { invite, deviceToken, nickname }),
    me: token => send('/v1/me', 'GET', token),
    rename: (token, nickname) => send('/v1/me', 'PATCH', token, { nickname }),
    leave: token => send('/v1/me', 'DELETE', token),
    traffic: (id, token) => send('/v1/traffic/' + id, 'GET', token),
  };
}

function relayOn(db, options) {
  return client(createTrafficRelay({ store: createSqlStore(db), courses: trafficCourses(), queryIts: async () => [], ...options }).handle);
}

test('migrations apply over the untracked first schema already on the remote database', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'speed-tour-migrate-'));
  const file = join(directory, 'relay.sqlite');
  const raw = new DatabaseSync(file);
  raw.exec(readFileSync(new URL('./migrations/0001_relay.sql', import.meta.url), 'utf8'));
  raw.exec("INSERT INTO quotas (month, calls) VALUES ('2026-12', 4)");
  raw.close();
  const db = openLocalDatabase(file);
  t.after(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });
  assert.equal(await db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name = 'devices'").first().then(row => row.n), 0);
  assert.equal((await db.prepare("SELECT calls FROM quotas WHERE month = '2026-12'").first()).calls, 4);
  assert.deepEqual((await db.prepare('SELECT key, value FROM settings ORDER BY key').all()).results.map(row => ({ ...row })),
    [{ key: 'its_monthly_limit', value: 100 }, { key: 'member_monthly_limit', value: 30 }]);
});

test('members join once with an invite, retry a lost response, replace a device and leave', async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  const owner = randomHex(32), other = randomHex(32);
  let calls = 0;
  const courses = trafficCourses();
  const relay = relayOn(db, { queryIts: async course => {
    assert.deepEqual(course, courses.get('SS1'));
    calls++;
    return [];
  } });
  const code = await addInvite(db);
  assert.equal((await relay.traffic('SS1', owner)).status, 401);
  assert.equal((await relay.join(newInviteCode(), owner, '레인')).status, 401);
  assert.equal((await relay.join('nope', owner, '레인')).status, 401);
  assert.equal((await relay.join(code, 'x'.repeat(64), '레인')).status, 400);
  assert.deepEqual(await (await relay.join(code, owner)).json(), { error: 'invalid_nickname' });
  assert.equal((await relay.join(code, owner, '레\u202e인')).status, 400);

  const joined = await relay.join(code, owner, '  레인  ');
  assert.equal(joined.status, 200);
  assert.deepEqual({ ...(await joined.json()).member, joinedAt: 0 },
    { nickname: '레인', status: 'active', joinedAt: 0, month: (await (await relay.me(owner)).json()).member.month, used: 0, monthlyLimit: 30 });
  // A lost response: the same device sends the same code again, typed differently.
  assert.equal((await relay.join(code.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o'), owner)).status, 200);
  assert.equal((await relay.join(code, other, '남')).status, 401);
  assert.equal((await relay.rename(owner, '\u0007')).status, 400);
  assert.equal((await (await relay.rename(owner, '새 이름')).json()).member.nickname, '새 이름');
  assert.equal((await relay.traffic('ZZ1', owner)).status, 404);
  assert.equal((await relay.traffic('SS1?lat=38', owner)).status, 404);
  assert.equal((await relay.traffic('SS1', owner)).status, 200);
  assert.equal(calls, 1);

  // A new phone: the admin issues a device code for the member; the old device stops working.
  const { id } = await db.prepare('SELECT id FROM members').first();
  const replacement = await addInvite(db, { memberId: id });
  assert.equal((await relay.join(replacement, other)).status, 200);
  assert.equal((await relay.join(replacement, other)).status, 200);
  assert.equal((await relay.join(replacement, owner)).status, 401);
  assert.equal((await relay.me(owner)).status, 401);
  assert.equal((await (await relay.me(other)).json()).member.nickname, '새 이름');
  // A device that already belongs to a member cannot take another invite.
  assert.deepEqual(await (await relay.join(await addInvite(db), other, '둘')).json(), { error: 'device_in_use' });
  assert.equal((await relay.join(await addInvite(db, { days: -1 }), randomHex(32), '만료')).status, 401);
  const revoked = await addInvite(db);
  await db.prepare('UPDATE invites SET revoked_at = 1').bind().run();
  assert.equal((await relay.join(revoked, randomHex(32), '취소')).status, 401);

  await db.prepare("UPDATE members SET status = 'suspended'").bind().run();
  assert.deepEqual(await (await relay.traffic('SS1', other)).json(), { error: 'suspended' });
  assert.equal((await (await relay.me(other)).json()).member.status, 'suspended');

  assert.deepEqual(await (await relay.leave(other)).json(), { deleted: true });
  assert.equal((await relay.me(other)).status, 401);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM members').first()).n, 0);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM invites WHERE used_device IS NOT NULL').first()).n, 0);
  assert.equal(calls, 1);
});

test('racing joins bind one device per code and one code per device, and roll back the loser', async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  const relay = relayOn(db);
  // Two phones send the same code at once: one joins, the other is refused.
  const shared = await addInvite(db);
  const statuses = await Promise.all([relay.join(shared, randomHex(32), '가'), relay.join(shared, randomHex(32), '나')])
    .then(answers => answers.map(answer => answer.status).sort());
  assert.deepEqual(statuses, [200, 401]);
  // One phone sends two codes at once: both pass the first check, the second insert breaks the
  // device's uniqueness, and its whole batch rolls back, so that code is still unused.
  const phone = randomHex(32);
  const [first, second] = [await addInvite(db), await addInvite(db)];
  const answers = await Promise.all([relay.join(first, phone, '다'), relay.join(second, phone, '다')]);
  assert.deepEqual(answers.map(answer => answer.status).sort(), [200, 409]);
  const loser = answers[0].status === 409 ? first : second;
  const unused = await db.prepare('SELECT used_at, used_by FROM invites WHERE code_hash = ?').bind(await sha256(normalizeInvite(loser))).first();
  assert.deepEqual({ ...unused }, { used_at: null, used_by: null });
  assert.equal((await db.prepare('SELECT count(*) AS n FROM members').first()).n, 2);
});

test('a replaced phone, a departed member and a failing database change nothing and answer in JSON', async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  const store = createSqlStore(db);
  const relay = relayOn(db);
  const oldPhone = randomHex(32);
  await relay.join(await addInvite(db), oldPhone, '민수');
  const member = await store.memberByDevice(await sha256(oldPhone));
  const replacement = await addInvite(db, { memberId: member.id });
  assert.equal((await relay.join(replacement, randomHex(32))).status, 200);
  // A request from the old phone that was authorized just before the swap.
  assert.equal(await store.rename(member.id, member.device_hash, '가로챔'), false);
  assert.equal(await store.remove(member.id, member.device_hash), false);
  const kept = await db.prepare('SELECT nickname FROM members WHERE id = ?').bind(member.id).first();
  assert.equal(kept.nickname, '민수');
  assert.equal(await store.spendMember(member.id, member.device_hash, '2026-12', 30), false);

  // A member that left between authorizing and spending gets no usage row and no ITS call.
  const leaver = randomHex(32);
  await relay.join(await addInvite(db), leaver, '떠남');
  const gone = await store.memberByDevice(await sha256(leaver));
  assert.equal((await relay.leave(leaver)).status, 200);
  assert.equal(await store.spendMember(gone.id, gone.device_hash, '2026-12', 30), false);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM member_usage WHERE member_id = ?').bind(gone.id).first()).n, 0);

  // The relay-wide spend failing refunds the member; a rejected join is a JSON 502, not an uncaught error.
  const phone = randomHex(32);
  await relay.join(await addInvite(db), phone, '환불');
  const broken = { ...store, spendIts: async () => { throw new Error('D1 down'); } };
  let itsCalls = 0;
  const flaky = client(createTrafficRelay({ store: broken, courses: trafficCourses(), queryIts: async () => { itsCalls += 1; return []; } }).handle);
  assert.equal((await flaky.traffic('SS1', phone)).status, 502);
  assert.equal(itsCalls, 0);
  assert.equal((await (await relay.me(phone)).json()).member.used, 0);
  const failingJoin = client(createTrafficRelay({ store: { ...store, join: async () => { throw new Error('D1 down'); } },
    courses: trafficCourses(), queryIts: async () => [] }).handle);
  const answer = await failingJoin.join(await addInvite(db), randomHex(32), '실패');
  assert.equal(answer.status, 502);
  assert.deepEqual(await answer.json(), { error: 'unavailable' });
});

test('rejects oversized and malformed requests', async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  const { handle } = createTrafficRelay({ store: createSqlStore(db), courses: trafficCourses(), queryIts: async () => [] });
  const post = body => handle(new Request(origin + '/v1/members', { method: 'POST', body }));
  assert.equal((await post('x'.repeat(2048))).status, 413);
  assert.equal((await handle(new Request(origin + '/v1/members', {
    method: 'POST', headers: { 'Content-Length': '2048' }, body: '{}',
  }))).status, 413);
  const chunks = new ReadableStream({ start(controller) {
    for (let i = 0; i < 4; i++) controller.enqueue(new TextEncoder().encode('가'.repeat(100)));
    controller.close();
  } });
  assert.equal((await handle(new Request(origin + '/v1/members', { method: 'POST', body: chunks, duplex: 'half' }))).status, 413);
  assert.equal((await post('{')).status, 400);
  assert.equal((await post('[]')).status, 400);
  assert.equal((await post(null)).status, 400);
  assert.equal((await handle(new Request(origin + '/v1/members'))).status, 404);
  assert.equal((await handle(new Request(origin + '/v1/me', { method: 'PUT' }))).status, 404);
  assert.equal((await handle(new Request(origin + '/v1/device/register', { method: 'POST', body: '{}' }))).status, 404);
  assert.equal(normalizeNickname('a'.repeat(21)), null);
  assert.equal(normalizeNickname('가'.repeat(20)), '가'.repeat(20));
  assert.equal(normalizeNickname('민\ufffd수'), null);
});

test('counts ITS calls per member and for the relay, reuses a course for 5 minutes and resets at the KST month', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'speed-tour-its-'));
  const file = join(directory, 'relay.sqlite');
  const db = openLocalDatabase(file);
  const restarted = openLocalDatabase(file);
  t.after(() => {
    restarted.close();
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });
  let now = Date.parse('2026-12-31T14:50:00Z');
  let calls = 0;
  const reading = [{ linkId: '2650024100', speedKmh: 64, createdAt: '20261231235000' }];
  const options = { clock: () => now, queryIts: async () => { calls++; return reading; } };
  await db.prepare("UPDATE settings SET value = CASE key WHEN 'its_monthly_limit' THEN 3 ELSE 2 END").bind().run();
  const first = relayOn(db, options);
  const a = randomHex(32), b = randomHex(32);
  assert.equal((await first.join(await addInvite(db, { now }), a, 'A')).status, 200);
  assert.equal((await first.join(await addInvite(db, { now }), b, 'B')).status, 200);
  const [, courseB, courseC, courseD, courseE] = trafficCourses().keys();

  const response = await first.traffic('SS1', a);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual((await response.json()).readings, reading);
  // Another Worker instance on the same database reuses the course within 5 minutes, uncounted.
  const second = relayOn(restarted, options);
  const cached = await second.traffic('SS1', b);
  assert.deepEqual((await cached.json()).readings, reading);
  assert.equal(calls, 1);
  assert.equal((await second.traffic(courseB, a)).status, 200);
  assert.deepEqual(await (await second.traffic(courseC, a)).json(), { error: 'member_quota' });
  assert.equal((await second.traffic(courseC, b)).status, 200);
  const spent = await second.traffic(courseD, b);
  assert.equal(spent.status, 429);
  assert.deepEqual(await spent.json(), { error: 'quota' });
  assert.equal(calls, 3);
  assert.deepEqual((await db.prepare('SELECT calls FROM member_usage ORDER BY calls DESC').all()).results.map(row => row.calls), [2, 1]);
  assert.equal((await db.prepare('SELECT calls FROM quotas').first()).calls, 3);
  assert.deepEqual((({ used, monthlyLimit }) => ({ used, monthlyLimit }))((await (await second.me(a)).json()).member), { used: 2, monthlyLimit: 2 });

  // A member limit of 0 blocks live calls without suspending the member.
  await db.prepare("UPDATE members SET monthly_limit = 0 WHERE nickname = 'B'").bind().run();
  now += 6 * 60_000; // 23:56 KST, the cache is stale
  assert.deepEqual(await (await second.traffic('SS1', b)).json(), { error: 'member_quota' });
  now += 5 * 60_000; // 00:01 KST on 1 January
  assert.equal((await second.traffic('SS1', a)).status, 200);
  assert.equal((await second.traffic(courseE, b)).status, 429);
  assert.equal(calls, 4);
});

test('the Worker entry answers 503 without its secret or database and relays with them', async t => {
  const db = openLocalDatabase(':memory:');
  const realFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
    db.close();
  });
  const unconfigured = await worker.fetch(new Request(origin + '/v1/traffic/SS1'), { DB: db });
  assert.equal(unconfigured.status, 503);
  assert.deepEqual(await unconfigured.json(), { error: 'unavailable' });
  assert.equal((await worker.fetch(new Request(origin + '/v1/traffic/SS1'), { ITS_API_KEY: randomHex(16) })).status, 503);

  const key = randomHex(16), credential = randomHex(32);
  const link = [...trafficCourses().get('SS1').linkIds][0];
  globalThis.fetch = async address => {
    assert.equal(new URL(address).searchParams.get('apiKey'), key);
    return Response.json({ header: { resultCode: 0 }, body: { items: [{ linkId: link, speed: '39.5' }] } });
  };
  const env = { DB: db, ITS_API_KEY: key + '\n' };
  const relay = client(request => worker.fetch(request, env));
  assert.equal((await relay.join(await addInvite(db), credential, '레인')).status, 200);
  const response = await relay.traffic('SS1', credential);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).readings, [{ linkId: link, speedKmh: 39.5, createdAt: null }]);
  // Bindings are read per request: another database has no such member.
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
