import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';

import { trafficCourses } from '../server/its-provider.mjs';
import { openLocalDatabase } from '../server/local-d1.mjs';
import { sha256 } from '../server/shared.mjs';
import { createSqlStore, createTrafficRelay } from '../server/traffic-relay.mjs';
import { createAdminApi } from './admin-api.mjs';
import worker from './worker.mjs';

const origin = 'https://admin.test';
const adminKey = randomBytes(32).toString('hex');
const randomHex = bytes => randomBytes(bytes).toString('hex');

function adminOn(db, clock = Date.now) {
  const { handle } = createAdminApi({ db, adminKey, clock });
  let cookie = '';
  // Sends what the admin page sends; `extra` overrides a header, and null leaves it out.
  const call = async (path, method = 'GET', body, extra = {}) => {
    const headers = { ...(cookie ? { Cookie: cookie } : {}),
      ...(method === 'GET' ? {} : { 'X-Requested-With': 'speed-tour-admin', Origin: origin }), ...extra };
    for (const name of Object.keys(headers)) if (headers[name] === null) delete headers[name];
    const response = await handle(new Request(origin + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }));
    const set = response.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    return { status: response.status, data: await response.json(), headers: response.headers };
  };
  return { call, setCookie: value => { cookie = value; } };
}

function relayOn(db, clock = Date.now) {
  const { handle } = createTrafficRelay({ store: createSqlStore(db), courses: trafficCourses(), queryIts: async () => [], clock });
  return {
    join: (invite, deviceToken, nickname) => handle(new Request('https://relay.test/v1/members', {
      method: 'POST', body: JSON.stringify({ invite, deviceToken, nickname }) })),
    traffic: (token, course = 'SS1') => handle(new Request('https://relay.test/v1/traffic/' + course, {
      headers: { Authorization: 'Bearer ' + token } })),
    me: async token => (await (await handle(new Request('https://relay.test/v1/me', {
      headers: { Authorization: 'Bearer ' + token } }))).json()).member,
    board: (token, path, method = 'GET', body) => handle(new Request('https://relay.test/v1/board/' + path, {
      method, headers: { Authorization: 'Bearer ' + token }, body: body === undefined ? undefined : JSON.stringify(body) })),
  };
}

test('refuses a weak or missing admin key and a missing database', async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  assert.throws(() => createAdminApi({ db, adminKey: 'short' }), /ADMIN_KEY/);
  assert.throws(() => createAdminApi({ db, adminKey: 'x'.repeat(31) + '!' }), /ADMIN_KEY/);
  assert.throws(() => createAdminApi({ db: undefined, adminKey }), /DB/);
  const unconfigured = await worker.fetch(new Request(origin + '/api/overview'), { DB: db });
  assert.equal(unconfigured.status, 503);
  // Pages are served by Workers assets; the Worker passes anything outside /api/ to them.
  const page = await worker.fetch(new Request(origin + '/'), { ASSETS: { fetch: async () => new Response('page') } });
  assert.equal(await page.text(), 'page');
});

test('signs in with the admin key into a strict session cookie, throttles guesses and signs out', async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  let now = Date.parse('2026-12-15T00:00:00Z');
  const admin = adminOn(db, () => now);
  assert.deepEqual((await admin.call('/api/session')).data, { signedIn: false });
  assert.equal((await admin.call('/api/overview')).status, 401);
  assert.equal((await admin.call('/api/session', 'POST', { key: adminKey }, { 'X-Requested-With': '' })).status, 403);
  assert.equal((await admin.call('/api/session', 'POST', { key: adminKey }, { Origin: 'https://evil.test' })).status, 403);
  assert.equal((await admin.call('/api/session', 'POST', { key: adminKey }, { Origin: null })).status, 403);

  const signed = await admin.call('/api/session', 'POST', { key: adminKey });
  assert.equal(signed.status, 200);
  assert.match(signed.headers.get('set-cookie'), /^__Host-st_admin=[a-f0-9]{64}; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=28800$/);
  assert.equal(signed.headers.get('x-frame-options'), 'DENY');
  assert.equal((await admin.call('/api/overview')).status, 200);
  const token = signed.headers.get('set-cookie').split(';')[0].split('=')[1];
  const sessions = (await db.prepare('SELECT token_hash FROM admin_sessions').all()).results.map(row => row.token_hash);
  assert.deepEqual(sessions, [await sha256(token)]); // only the hash of the cookie is stored
  now += 8 * 3600_000; // the session ends after 8 hours
  assert.equal((await admin.call('/api/overview')).status, 401);
  assert.equal((await admin.call('/api/session', 'POST', { key: adminKey })).status, 200);
  assert.equal((await admin.call('/api/session', 'DELETE')).status, 200);
  assert.equal((await admin.call('/api/overview')).status, 401);

  // Fifteen wrong keys sent at once from one address: ten are checked, five are refused unchecked.
  const guesser = adminOn(db, () => now);
  const from = { 'CF-Connecting-IP': '203.0.113.7' };
  const guesses = await Promise.all(Array.from({ length: 15 }, () => guesser.call('/api/session', 'POST', { key: randomHex(32) }, from)));
  assert.deepEqual([401, 429].map(status => guesses.filter(guess => guess.status === status).length), [10, 5]);
  assert.equal((await guesser.call('/api/session', 'POST', { key: adminKey }, from)).status, 429);
  // Another address is not locked out by them, and no address is stored in the clear.
  const other = adminOn(db, () => now);
  assert.equal((await other.call('/api/session', 'POST', { key: adminKey }, { 'CF-Connecting-IP': '198.51.100.4' })).status, 200);
  const buckets = JSON.stringify((await db.prepare('SELECT * FROM admin_login_failures').all()).results);
  assert.equal(buckets.includes('203.0.113.7') || buckets.includes('198.51.100.4'), false);
  now += 10 * 60_000;
  assert.equal((await guesser.call('/api/session', 'POST', { key: adminKey }, from)).status, 200);
  // A forged cookie opens nothing.
  guesser.setCookie('__Host-st_admin=' + randomHex(32));
  assert.equal((await guesser.call('/api/members')).status, 401);
});

test('issues invites and device codes the relay accepts, manages members and limits, and keeps a log', async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  let now = Date.now();
  const admin = adminOn(db, () => now);
  const relay = relayOn(db);
  await admin.call('/api/session', 'POST', { key: adminKey });

  assert.equal((await admin.call('/api/invites', 'POST', { memo: '민수', days: 31 })).status, 400);
  assert.equal((await admin.call('/api/invites', 'POST', { memo: 'x'.repeat(41) })).status, 400);
  assert.equal((await admin.call('/api/invites', 'POST', { memo: '\ufffd\ufffd' })).status, 400);
  const issued = await admin.call('/api/invites', 'POST', { memo: '민수', days: 3 });
  assert.equal(issued.status, 201);
  assert.match(issued.data.code, /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
  const listed = await admin.call('/api/invites');
  assert.equal(JSON.stringify(listed.data).includes(issued.data.code.replace(/-/g, '')), false);
  assert.deepEqual((({ kind, memo, state }) => ({ kind, memo, state }))(listed.data.invites[0]), { kind: 'join', memo: '민수', state: 'pending' });

  const phone = randomHex(32);
  assert.equal((await relay.join(issued.data.code, phone, '민수')).status, 200);
  const [member] = (await admin.call('/api/members')).data.members;
  assert.deepEqual((({ nickname, status, used, effectiveLimit, monthlyLimit, hasDevice }) =>
    ({ nickname, status, used, effectiveLimit, monthlyLimit, hasDevice }))(member),
  { nickname: '민수', status: 'active', used: 0, effectiveLimit: 30, monthlyLimit: null, hasDevice: true });
  assert.equal((await admin.call('/api/invites')).data.invites[0].usedBy, '민수');

  // Revoking: only a pending code.
  const spare = await admin.call('/api/invites', 'POST', {});
  const spareId = (await admin.call('/api/invites')).data.invites.find(invite => invite.state === 'pending').id;
  assert.equal((await admin.call(`/api/invites/${spareId}`, 'DELETE')).status, 200);
  assert.equal((await admin.call(`/api/invites/${spareId}`, 'DELETE')).status, 409);
  assert.equal((await relay.join(spare.data.code, randomHex(32), '늦음')).status, 401);

  // Suspend, limit and rename.
  assert.equal((await admin.call(`/api/members/${member.id}`, 'PATCH', { status: 'gone' })).status, 400);
  assert.equal((await admin.call(`/api/members/${member.id}`, 'PATCH', { monthlyLimit: 1001 })).status, 400);
  assert.equal((await admin.call(`/api/members/${member.id}`, 'PATCH', { status: 'suspended', monthlyLimit: 5, nickname: '민수2' })).status, 200);
  assert.equal((await relay.traffic(phone)).status, 403);
  assert.equal((await admin.call(`/api/members/${member.id}`, 'PATCH', { status: 'active', monthlyLimit: null })).status, 200);
  assert.equal((await relay.traffic(phone)).status, 200);
  assert.equal((await admin.call(`/api/members/${'0'.repeat(16)}`, 'PATCH', { status: 'active' })).status, 404);

  // A new phone for the same member. A second device code cancels the first, so only the newest works.
  const stale = await admin.call(`/api/members/${member.id}/device-code`, 'POST', { days: 7 });
  // The newest-first assertion needs distinct created_at values even on a fast runner.
  now += 1;
  const replacement = await admin.call(`/api/members/${member.id}/device-code`, 'POST', { days: 7 });
  assert.equal(replacement.status, 201);
  assert.equal((await relay.join(stale.data.code, randomHex(32))).status, 401);
  const newPhone = randomHex(32);
  assert.equal((await relay.join(replacement.data.code, newPhone)).status, 200);
  assert.equal((await relay.traffic(phone)).status, 401);
  assert.equal((await relay.traffic(newPhone)).status, 200);
  const deviceRows = (await admin.call('/api/invites')).data.invites.filter(invite => invite.kind === 'device');
  assert.deepEqual(deviceRows.map(invite => [invite.state, invite.target]), [['used', '민수2'], ['revoked', '민수2']]);

  // Limits are read by the relay from the same table: a lower member limit stops the next uncached call.
  assert.equal((await admin.call('/api/settings', 'PUT', { itsMonthlyLimit: -1, memberMonthlyLimit: 3 })).status, 400);
  assert.equal((await admin.call('/api/settings', 'PUT', { itsMonthlyLimit: 500, memberMonthlyLimit: 1 })).status, 200);
  assert.equal((await relay.me(newPhone)).monthlyLimit, 1);
  const refused = await relay.traffic(newPhone, 'SS10');
  assert.deepEqual([refused.status, await refused.json()], [429, { error: 'member_quota' }]);
  const overview = (await admin.call('/api/overview')).data;
  assert.deepEqual({ its: overview.its, member: overview.memberDefaultLimit, members: overview.members },
    { its: { used: 1, limit: 500 }, member: 1, members: { active: 1, suspended: 0 } }); // one ITS call, then the 5-minute cache

  // An expired code cannot be cancelled: it stays expired.
  assert.equal((await admin.call('/api/invites', 'POST', { memo: '만료 예정', days: 1 })).status, 201);
  const expiredId = (await admin.call('/api/invites')).data.invites.find(invite => invite.memo === '만료 예정').id;
  await db.prepare('UPDATE invites SET expires_at = ? WHERE code_hash = ?').bind(now - 1, expiredId).run();
  assert.equal((await admin.call(`/api/invites/${expiredId}`, 'DELETE')).status, 409);
  assert.equal((await admin.call('/api/invites')).data.invites.find(invite => invite.id === expiredId).state, 'expired');

  assert.equal((await admin.call(`/api/members/${member.id}`, 'DELETE')).status, 200);
  assert.equal((await relay.traffic(newPhone)).status, 401);
  assert.equal((await admin.call(`/api/members/${member.id}`, 'DELETE')).status, 404);
  assert.equal((await admin.call(`/api/members/${member.id}/device-code`, 'POST', {})).status, 404);
  // Deleting leaves no nickname, memo, device or member link behind, in the codes or the log.
  const left = JSON.stringify([(await db.prepare('SELECT * FROM invites').all()).results,
    (await db.prepare('SELECT * FROM admin_events').all()).results]);
  for (const trace of ['민수', await sha256(newPhone), await sha256(phone)]) assert.equal(left.includes(trace), false, trace);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM invites WHERE used_by = ?').bind(member.id).first()).n, 0);
  const events = (await admin.call('/api/overview')).data.events.reverse();
  assert.deepEqual(events.map(event => event.action), ['login', 'invite_created', 'invite_created', 'invite_revoked',
    'member_updated', 'member_updated', 'device_code_created', 'device_code_created', 'settings_updated', 'invite_created',
    'member_deleted']);
  assert.deepEqual(events.filter(event => event.action !== 'login' && !event.action.startsWith('invite'))
    .map(({ target, detail }) => [target, detail]), [
    ['삭제된 회원', 'status=suspended, monthly_limit=5, nickname'], ['삭제된 회원', 'status=active, monthly_limit=default'],
    ['삭제된 회원', ''], ['삭제된 회원', ''], ['', 'ITS 500 · member 1'], ['삭제된 회원', '']]);
});

test('lists reported posts first, hides, shows and deletes them, and logs only IDs', async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  let now = Date.parse('2026-12-15T03:00:00Z');
  const admin = adminOn(db, () => now);
  const relay = relayOn(db, () => now);
  await admin.call('/api/session', 'POST', { key: adminKey });
  const authorOf = async token => (await db.prepare('SELECT id FROM members WHERE device_hash = ?').bind(await sha256(token)).first()).id;
  const join = async nickname => {
    const { data } = await admin.call('/api/invites', 'POST', {});
    const token = randomHex(32);
    assert.equal((await relay.join(data.code, token, nickname)).status, 200);
    return token;
  };
  const [a, b, c] = [await join('가람'), await join('나래'), await join('다솜')];
  const write = async (token, title) => {
    now += 1; // distinct creation times keep newest-first ordering deterministic
    return (await (await relay.board(token, 'posts', 'POST', {
      city: '강원 인제군', title, note: '아침 일찍', points: [[38.21, 128.35], [38.22, 128.36], [38.23, 128.36]] })).json()).post;
  };
  const report = async (token, id, reason) => assert.equal((await relay.board(token, `posts/${id}/report`, 'POST', { reason })).status, 200);
  const [p1, p2, p3] = [await write(a, '미시령 옛길'), await write(b, '한계령'), await write(c, '진부령')];
  await report(b, p1.id, 'spam');
  await report(c, p1.id, 'danger');
  await report(a, p2.id, 'spam');
  await report(a, p3.id, 'other');
  await report(b, p3.id, 'other');
  await report(c, p2.id, 'privacy');
  await report(a, p3.id, 'spam'); // a second report from the same member is not counted

  const ids = async filter => (await admin.call('/api/board' + (filter ? `?filter=${filter}` : ''))).data.posts.map(post => post.id);
  const listed = (await admin.call('/api/board')).data.posts;
  assert.deepEqual(listed[0], { id: p3.id, city: '강원 인제군', title: '진부령', note: '아침 일찍', pointCount: 3,
    distanceM: p3.distanceM, memberId: await authorOf(c), nickname: '다솜', createdAt: p3.createdAt, hidden: false,
    reports: 2, reasons: { other: 2 } });
  assert.deepEqual(listed.map(post => [post.id, post.reports]), [[p3.id, 2], [p2.id, 2], [p1.id, 2]]);
  assert.deepEqual(listed[2].reasons, { danger: 1, spam: 1 });
  assert.deepEqual((({ boardPosts, boardReported }) => ({ boardPosts, boardReported }))((await admin.call('/api/overview')).data),
    { boardPosts: 3, boardReported: 3 });

  // Hidden: out of the queue and out of every member view, until shown again.
  assert.equal((await admin.call(`/api/board/${p1.id}`, 'PATCH', { hidden: 'yes' })).status, 400);
  assert.equal((await admin.call(`/api/board/${p1.id}`, 'PATCH', { hidden: true }, { 'X-Requested-With': null })).status, 403);
  assert.deepEqual((await admin.call(`/api/board/${p1.id}`, 'PATCH', { hidden: true })).data, { updated: true });
  assert.equal((await relay.board(b, `posts/${p1.id}`)).status, 404);
  assert.deepEqual(await ids(), [p3.id, p2.id]);
  assert.deepEqual(await ids('hidden'), [p1.id]);
  assert.deepEqual((await admin.call('/api/overview')).data.boardPosts, 2);
  assert.equal((await admin.call(`/api/board/${p1.id}`, 'PATCH', { hidden: false })).status, 200);
  assert.equal((await relay.board(b, `posts/${p1.id}`)).status, 200);

  // A post without reports shows only under all, after the reported ones.
  const quiet = await write(c, '조용한 길');
  assert.deepEqual(await ids('all'), [p3.id, p2.id, p1.id, quiet.id]);
  assert.equal((await admin.call('/api/board?filter=new')).status, 400);
  assert.equal((await admin.call('/api/board?filter=all&limit=5')).status, 400);

  assert.deepEqual((await admin.call(`/api/board/${p2.id}`, 'DELETE')).data, { deleted: true });
  assert.equal((await admin.call(`/api/board/${p2.id}`, 'DELETE')).status, 404);
  assert.equal((await admin.call(`/api/board/${p2.id}`, 'PATCH', { hidden: true })).status, 404);
  assert.equal((await admin.call('/api/board/xyz', 'DELETE')).status, 404);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM board_reports WHERE post_id = ?').bind(p2.id).first()).n, 0);

  // The log names the author and the post ID; the page shows the author's current nickname.
  const logged = (await db.prepare("SELECT action, member_id, detail FROM admin_events WHERE action LIKE 'board%' ORDER BY id").all()).results;
  assert.deepEqual(logged.map(row => ({ ...row })), [
    { action: 'board_hide', member_id: await authorOf(a), detail: p1.id },
    { action: 'board_show', member_id: await authorOf(a), detail: p1.id },
    { action: 'board_delete', member_id: await authorOf(b), detail: p2.id }]);
  const log = JSON.stringify((await db.prepare('SELECT * FROM admin_events').all()).results);
  for (const word of ['가람', '나래', '미시령', '한계령', '아침']) assert.equal(log.includes(word), false, word);
  assert.deepEqual((await admin.call('/api/overview')).data.events.slice(0, 3).map(({ action, target }) => [action, target]),
    [['board_delete', '나래'], ['board_show', '가람'], ['board_hide', '가람']]);

  // Deleting a member removes its posts and its reports on other posts.
  assert.equal((await admin.call(`/api/members/${await authorOf(a)}`, 'DELETE')).status, 200);
  assert.deepEqual(await ids('all'), [p3.id, quiet.id]);
  assert.deepEqual((await admin.call('/api/board?filter=all')).data.posts[0].reasons, { other: 1 });
});

test('routes need a session and the right method, and bodies are limited', async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  const admin = adminOn(db);
  for (const [path, method] of [['/api/members', 'GET'], ['/api/invites', 'POST'], ['/api/settings', 'PUT'],
    [`/api/members/${'a'.repeat(16)}`, 'DELETE'], [`/api/invites/${'b'.repeat(64)}`, 'DELETE'], ['/api/board', 'GET'],
    [`/api/board/${'c'.repeat(16)}`, 'PATCH'], [`/api/board/${'c'.repeat(16)}`, 'DELETE']]) {
    assert.equal((await admin.call(path, method, method === 'GET' || method === 'DELETE' ? undefined : {})).status, 401, path);
  }
  await admin.call('/api/session', 'POST', { key: adminKey });
  assert.equal((await admin.call('/api/members', 'POST', {})).status, 404);
  assert.equal((await admin.call('/api/members/xyz', 'DELETE')).status, 404);
  assert.equal((await admin.call('/api/overview?x=1')).status, 404);
  assert.equal((await admin.call('/api/invites', 'POST', { memo: 'x'.repeat(2000) })).status, 413);
  assert.equal((await admin.call('/api/session', 'PUT', {})).status, 404);
});
