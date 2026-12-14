import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createBoard } from './board.mjs';
import { trafficCourses } from './its-provider.mjs';
import { openLocalDatabase } from './local-d1.mjs';
import { newInviteCode, normalizeInvite, sha256 } from './shared.mjs';
import { createSqlStore, createTrafficRelay } from './traffic-relay.mjs';

const randomHex = bytes => randomBytes(bytes).toString('hex');
const origin = 'https://relay.test';
const DAY = 86_400_000;
const course = { city: '강원 인제군', title: '미시령 옛길', note: '', points: [[38.21, 128.35], [38.22, 128.36]] };
const count = async (db, sql, ...args) => (await db.prepare(`SELECT count(*) AS n FROM ${sql}`).bind(...args).first()).n;

/** A relay on `db` with board helpers that answer { status, data }. */
function boardOn(db, clock = Date.now) {
  const { handle } = createTrafficRelay({ store: createSqlStore(db), courses: trafficCourses(), queryIts: async () => [], clock });
  const send = async (path, method = 'GET', token = null, body = undefined, headers = {}) => {
    const response = await handle(new Request(origin + path, {
      method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    }));
    return { status: response.status, data: await response.json() };
  };
  return {
    send,
    async join(nickname) {
      const code = newInviteCode();
      const now = clock();
      await db.prepare('INSERT INTO invites (code_hash, memo, created_at, expires_at) VALUES (?, ?, ?, ?)')
        .bind(await sha256(normalizeInvite(code)), '', now, now + 7 * DAY).run();
      const token = randomHex(32);
      assert.equal((await send('/v1/members', 'POST', null, { invite: code, deviceToken: token, nickname })).status, 200);
      return token;
    },
    cities: token => send('/v1/board/cities', 'GET', token),
    page: (token, query) => send('/v1/board/posts?' + new URLSearchParams(query), 'GET', token),
    read: (token, id) => send(`/v1/board/posts/${id}`, 'GET', token),
    post: (token, body) => send('/v1/board/posts', 'POST', token, body),
    remove: (token, id) => send(`/v1/board/posts/${id}`, 'DELETE', token),
    report: (token, id, reason) => send(`/v1/board/posts/${id}/report`, 'POST', token, { reason }),
  };
}

const memberId = async (db, token) => (await db.prepare('SELECT id FROM members WHERE device_hash = ?').bind(await sha256(token)).first()).id;

test('0003 applies over a database already at 0002 and keeps its members', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'speed-tour-board-'));
  const file = join(directory, 'relay.sqlite');
  const raw = new DatabaseSync(file);
  raw.exec('CREATE TABLE local_migrations (name TEXT PRIMARY KEY)');
  for (const name of ['0001_relay.sql', '0002_members.sql']) {
    raw.exec(readFileSync(new URL(`./migrations/${name}`, import.meta.url), 'utf8'));
    raw.prepare('INSERT INTO local_migrations (name) VALUES (?)').run(name);
  }
  raw.exec("INSERT INTO members (id, nickname, created_at) VALUES ('0123456789abcdef', '레인', 1)");
  raw.close();
  const db = openLocalDatabase(file);
  t.after(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });
  assert.deepEqual((await db.prepare('SELECT name FROM local_migrations ORDER BY name').all()).results.map(row => row.name),
    ['0001_relay.sql', '0002_members.sql', '0003_board.sql']);
  assert.equal((await db.prepare('SELECT nickname FROM members').first()).nickname, '레인');
  assert.equal(await count(db, 'board_posts'), 0);
  assert.equal(await count(db, 'board_reports'), 0);
});

test('members post a course, read it with the author\'s current nickname and page a city newest first', async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  let now = Date.parse('2026-12-15T03:00:00Z');
  const board = boardOn(db, () => now);
  const [a, b] = [await board.join('에이'), await board.join('비')];

  // Text is trimmed and spaces collapse, the note keeps its line break, coordinates are rounded to
  // 5 decimals and a point repeated in a row is dropped; the server measures the length.
  const created = await board.post(a, { city: '강원 인제군', title: '  미시령   옛길 ', note: ' 첫 줄\r\n둘째  줄 ',
    points: [[37.500001, 127], [37.5, 127.000002], [37.51, 127]] });
  assert.equal(created.status, 201);
  const { post } = created.data;
  assert.match(post.id, /^[a-f0-9]{16}$/);
  const authorKey = (await sha256(`board-author\n${await memberId(db, a)}`)).slice(0, 16);
  assert.deepEqual(post, { id: post.id, city: '강원 인제군', title: '미시령 옛길', note: '첫 줄\n둘째 줄',
    points: [[37.5, 127], [37.51, 127]], distanceM: 1112, nickname: '에이', authorKey, mine: true, createdAt: now });
  assert.deepEqual((await board.read(b, post.id)).data.post, { ...post, mine: false });
  assert.equal((await board.send('/v1/me', 'PATCH', a, { nickname: '새 이름' })).status, 200);
  assert.equal((await board.read(b, post.id)).data.post.nickname, '새 이름');

  // Cities with visible posts, in the order of data/cities.ko.json.
  now += 1;
  assert.equal((await board.post(b, { ...course, city: '서울특별시' })).status, 201);
  assert.deepEqual((await board.cities(a)).data, { cities: [{ city: '서울특별시', count: 1 }, { city: '강원 인제군', count: 1 }] });

  // 22 posts at the same moment and one a millisecond later: two pages, nothing skipped or repeated.
  const city = '제주 서귀포시';
  now += 1;
  const tied = [];
  for (const name of ['가', '나', '다', '라', '마']) {
    const token = await board.join(name);
    for (let i = 0; i < (name === '마' ? 2 : 5); i++) tied.push((await board.post(token, { ...course, city })).data.post.id);
  }
  now += 1;
  const newest = (await board.post(a, { ...course, city })).data.post.id;
  const first = await board.page(b, { city });
  assert.equal(first.status, 200);
  assert.equal(first.data.posts.length, 20);
  assert.equal(first.data.posts[0].id, newest);
  assert.deepEqual(first.data.posts.slice(1).map(row => row.id), tied.toSorted().reverse().slice(0, 19));
  assert.equal(typeof first.data.next, 'string');
  const second = await board.page(b, { city, before: first.data.next });
  assert.deepEqual(second.data.posts.map(row => row.id), tied.toSorted().reverse().slice(19));
  assert.equal(second.data.next, null);
  assert.deepEqual((await board.page(b, { city: '부산 기장군' })).data, { posts: [], next: null });

  for (const query of [{}, { city: '인제군' }, { city, before: 'abc' }, { city, before: '1-xyz' }, { city, page: '2' }]) {
    assert.deepEqual(await board.page(a, query), { status: 400, data: { error: 'bad_request' } }, JSON.stringify(query));
  }
  assert.equal((await board.send(`/v1/board/posts?city=${encodeURIComponent(city)}&city=${encodeURIComponent(city)}`, 'GET', a)).status, 400);
  assert.deepEqual(await board.read(a, '0'.repeat(16)), { status: 404, data: { error: 'not_found' } });
  // Paths that are not board routes are refused before any authorization.
  for (const [path, method] of [['/v1/board/cities?x=1', 'GET'], ['/v1/board/posts/xyz', 'GET'], ['/v1/board/cities', 'POST'],
    ['/v1/board/posts', 'DELETE'], [`/v1/board/posts/${post.id}`, 'PATCH'], [`/v1/board/posts/${post.id}/report`, 'GET']]) {
    assert.deepEqual(await board.send(path, method), { status: 404, data: { error: 'not_found' } }, `${method} ${path}`);
  }
});

test('refuses every invalid post and stores none of them', async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  const board = boardOn(db);
  const token = await board.join('검사');
  const pair = (lat, lng) => [[lat, lng], [lat + 0.01, lng]];
  const invalid = {
    'no city': { ...course, city: undefined },
    'unknown city': { ...course, city: '인제군' },
    'short title': { ...course, title: ' 가 ' },
    'long title': { ...course, title: '가'.repeat(41) },
    'title not text': { ...course, title: 12 },
    'control character in title': { ...course, title: '미시\u0007령' },
    'U+FFFD in title': { ...course, title: '미시�령' },
    'direction override in note': { ...course, note: '메모‮' },
    'control character in note': { ...course, note: '메모\u0000' },
    'U+FFFD in note': { ...course, note: '�' },
    'long note': { ...course, note: '가'.repeat(501) },
    'note not text': { ...course, note: 5 },
    'no points': { ...course, points: undefined },
    'points not a list': { ...course, points: '38.21,128.35' },
    'one point': { ...course, points: [[38.21, 128.35]] },
    '61 points': { ...course, points: Array.from({ length: 61 }, (_, i) => [37 + i * 0.001, 128]) },
    'three numbers': { ...course, points: [[38.21, 128.35, 0], [38.22, 128.36]] },
    'point as object': { ...course, points: [{ lat: 38.21, lng: 128.35 }, [38.22, 128.36]] },
    'coordinate as text': { ...course, points: [['38.21', 128.35], [38.22, 128.36]] },
    'coordinate not finite': { ...course, points: [[null, 128.35], [38.22, 128.36]] },
    'south of the box': { ...course, points: pair(32.99, 126.5) },
    'north of the box': { ...course, points: [[38.995, 128], [39.005, 128]] },
    'west of the box': { ...course, points: pair(37.5, 123.99) },
    'east of the box': { ...course, points: pair(37.5, 132.01) },
    'one place after rounding': { ...course, points: [[38.21, 128.35], [38.210001, 128.350001]] },
    'under 100 m': { ...course, points: [[38.21, 128.35], [38.2108, 128.35]] },
    'over 300 km': { ...course, points: [[33.5, 126.5], [38.2, 128.5]] },
  };
  for (const [name, body] of Object.entries(invalid)) {
    assert.deepEqual(await board.post(token, body), { status: 400, data: { error: 'bad_request' } }, name);
  }
  assert.deepEqual(await board.send('/v1/board/posts', 'POST', token, '{'), { status: 400, data: { error: 'invalid_request' } });
  assert.deepEqual(await board.send('/v1/board/posts', 'POST', token, '[]'), { status: 400, data: { error: 'invalid_request' } });
  const oversized = { ...course, padding: 'x'.repeat(16 * 1024) };
  assert.deepEqual(await board.post(token, oversized), { status: 413, data: { error: 'invalid_request' } });
  assert.equal((await board.send('/v1/board/posts', 'POST', token, course, { 'Content-Length': String(16 * 1024 + 1) })).status, 413);
  assert.equal(await count(db, 'board_posts'), 0);

  // The edges themselves are accepted: 2 and 40 characters, a 500-character note, 60 points.
  const sixty = Array.from({ length: 60 }, (_, i) => [37 + i * 0.01, 128]);
  for (const body of [{ ...course, title: '고개' }, { ...course, title: '가'.repeat(40), note: '나'.repeat(500), points: sixty },
    { ...course, note: null }]) {
    assert.equal((await board.post(token, body)).status, 201);
  }
  assert.equal(await count(db, 'board_posts'), 3);
});

test('allows five posts per member per KST day, also when sent together', async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  let now = Date.parse('2026-12-15T14:58:00Z'); // 23:58 KST
  const board = boardOn(db, () => now);
  const [a, b] = [await board.join('하루'), await board.join('이웃')];
  const answers = await Promise.all(Array.from({ length: 6 }, () => board.post(a, course)));
  assert.deepEqual(answers.map(answer => answer.status).sort(), [201, 201, 201, 201, 201, 429]);
  assert.deepEqual(answers.find(answer => answer.status === 429).data, { error: 'board_quota' });
  assert.equal(await count(db, 'board_posts'), 5);
  assert.equal((await board.post(b, course)).status, 201); // the limit is per member

  now = Date.parse('2026-12-15T14:59:59.999Z');
  assert.equal((await board.post(a, course)).status, 429);
  now = Date.parse('2026-12-15T15:00:00Z'); // 00:00 KST, a new day
  const today = [];
  for (let i = 0; i < 5; i++) today.push((await board.post(a, course)).data.post.id);
  assert.equal(today.every(Boolean), true);
  assert.equal((await board.post(a, course)).status, 429);
  // The limit counts the posts the member still has today, so deleting one frees its place.
  assert.equal((await board.remove(a, today[0])).status, 200);
  assert.equal((await board.post(a, course)).status, 201);
});

test('unknown devices get 401 and suspended members 403 on every board route', async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  const board = boardOn(db);
  const [author, other] = [await board.join('작성자'), await board.join('정지')];
  const { id } = (await board.post(author, course)).data.post;
  await db.prepare("UPDATE members SET status = 'suspended' WHERE id = ?").bind(await memberId(db, other)).run();
  const routes = [['/v1/board/cities', 'GET'], ['/v1/board/posts?city=' + encodeURIComponent(course.city), 'GET'],
    ['/v1/board/posts', 'POST', course], [`/v1/board/posts/${id}`, 'GET'], [`/v1/board/posts/${id}`, 'DELETE'],
    [`/v1/board/posts/${id}/report`, 'POST', { reason: 'spam' }]];
  for (const [path, method, body] of routes) {
    assert.deepEqual(await board.send(path, method, null, body), { status: 401, data: { error: 'not_registered' } }, path);
    assert.deepEqual(await board.send(path, method, randomHex(32), body), { status: 401, data: { error: 'not_registered' } }, path);
    assert.deepEqual(await board.send(path, method, other, body), { status: 403, data: { error: 'suspended' } }, path);
  }
  await db.prepare("UPDATE members SET status = 'suspended' WHERE id = ?").bind(await memberId(db, author)).run();
  assert.deepEqual(await board.remove(author, id), { status: 403, data: { error: 'suspended' } });
  assert.equal(await count(db, 'board_posts'), 1);
  assert.equal(await count(db, 'board_reports'), 0);
});

test('a member suspended, replaced or gone after authorizing changes nothing', async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  const store = createSqlStore(db);
  const board = boardOn(db);
  const direct = createBoard({ store, clock: Date.now });
  const call = (member, path, method, body) => direct.match(new Request(origin + path, {
    method, body: body === undefined ? undefined : JSON.stringify(body) }), new URL(origin + path))(member);
  const [a, b] = [await board.join('가'), await board.join('나')];
  const { id } = (await board.post(a, course)).data.post;
  const before = await store.memberByDevice(await sha256(a));

  await db.prepare("UPDATE members SET status = 'suspended' WHERE id = ?").bind(before.id).run();
  assert.equal((await call(before, '/v1/board/posts', 'POST', course)).status, 403);
  await db.prepare("UPDATE members SET status = 'active', device_hash = ? WHERE id = ?").bind(await sha256(randomHex(32)), before.id).run();
  const removal = await call(before, `/v1/board/posts/${id}`, 'DELETE');
  assert.deepEqual([removal.status, await removal.json()], [401, { error: 'not_registered' }]);
  assert.equal(await count(db, 'board_posts'), 1);

  const reporter = await store.memberByDevice(await sha256(b));
  assert.equal((await board.send('/v1/me', 'DELETE', b)).status, 200);
  assert.equal((await call(reporter, `/v1/board/posts/${id}/report`, 'POST', { reason: 'spam' })).status, 401);
  assert.equal(await count(db, 'board_reports'), 0);
});

test('authors delete their own posts, members report others once, and hidden posts disappear', async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  const board = boardOn(db);
  const [a, b, c] = [await board.join('가'), await board.join('나'), await board.join('다')];
  const first = (await board.post(a, course)).data.post.id;
  assert.deepEqual(await board.remove(b, first), { status: 404, data: { error: 'not_found' } });
  assert.equal((await board.report(b, first, 'spam')).status, 200);
  assert.deepEqual(await board.remove(a, first), { status: 200, data: { ok: true } });
  assert.equal(await count(db, 'board_reports'), 0);
  assert.equal((await board.read(b, first)).status, 404);
  assert.equal((await board.remove(a, first)).status, 404);

  const second = (await board.post(a, course)).data.post.id;
  assert.deepEqual(await board.report(a, second, 'spam'), { status: 400, data: { error: 'bad_request' } });
  assert.deepEqual(await board.report(b, second, 'rude'), { status: 400, data: { error: 'bad_request' } });
  assert.equal((await board.send(`/v1/board/posts/${second}/report`, 'POST', b, '{')).status, 400);
  assert.deepEqual(await board.report(b, second, 'spam'), { status: 200, data: { ok: true } });
  assert.deepEqual(await board.report(b, second, 'danger'), { status: 200, data: { ok: true } });
  assert.equal((await board.report(c, second, 'privacy')).status, 200);
  assert.deepEqual((await db.prepare('SELECT reason FROM board_reports ORDER BY reason').all()).results.map(row => row.reason),
    ['privacy', 'spam']);
  assert.deepEqual(await board.report(b, '0'.repeat(16), 'spam'), { status: 404, data: { error: 'not_found' } });

  // Hidden by the admin: gone from every member view, and no longer reportable.
  await db.prepare('UPDATE board_posts SET hidden = 1 WHERE id = ?').bind(second).run();
  assert.equal((await board.read(b, second)).status, 404);
  assert.deepEqual((await board.page(b, { city: course.city })).data.posts, []);
  assert.deepEqual((await board.cities(b)).data.cities, []);
  assert.equal((await board.report(c, second, 'other')).status, 404);
  // The author can still delete it, and its reports go with it.
  assert.equal((await board.remove(a, second)).status, 200);
  assert.equal(await count(db, 'board_reports'), 0);
});

test('leaving removes the member\'s posts, the reports on them and the reports it made', async t => {
  const db = openLocalDatabase(':memory:');
  t.after(() => db.close());
  const store = createSqlStore(db);
  const board = boardOn(db);
  const [a, b, c] = [await board.join('가'), await board.join('나'), await board.join('다')];
  const ofA = (await board.post(a, course)).data.post.id;
  const ofB = (await board.post(b, course)).data.post.id;
  for (const [token, id] of [[a, ofB], [b, ofA], [c, ofA], [c, ofB]]) assert.equal((await board.report(token, id, 'spam')).status, 200);

  // A request from a phone replaced a moment ago removes nothing.
  const stale = await store.memberByDevice(await sha256(b));
  await db.prepare('UPDATE members SET device_hash = ? WHERE id = ?').bind(await sha256(randomHex(32)), stale.id).run();
  assert.equal(await store.remove(stale.id, stale.device_hash), false);
  assert.equal(await count(db, 'board_posts'), 2);
  assert.equal(await count(db, 'board_reports'), 4);

  const idOfA = await memberId(db, a);
  assert.equal((await board.send('/v1/me', 'DELETE', a)).status, 200);
  assert.deepEqual((await db.prepare('SELECT id FROM board_posts').all()).results.map(row => row.id), [ofB]);
  assert.deepEqual((await db.prepare('SELECT post_id, member_id FROM board_reports').all()).results.map(row => ({ ...row })),
    [{ post_id: ofB, member_id: await memberId(db, c) }]);
  assert.equal(await count(db, 'board_reports WHERE member_id = ?', idOfA), 0);
});
