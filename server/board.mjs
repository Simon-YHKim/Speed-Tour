import list from '../data/cities.ko.json' with { type: 'json' };
import { cleanText, randomHex, readJson, sendJson, sha256 } from './shared.mjs';

const DAY = 86_400_000;
const KST = 9 * 3600_000;
const PAGE = 20;
const DAILY_POSTS = 5;
const BODY_LIMIT = 16 * 1024;
const EARTH_RADIUS_M = 6_371_008.8; // the same mean radius as the app (mobile/src/geo/nearby.ts)
const CURSOR = /^(\d{1,15})-([a-f0-9]{16})$/;
const REASONS = new Set(['spam', 'danger', 'privacy', 'other']);
// The city keys are shared with the app and never change; the list order is the order of /v1/board/cities.
const CITIES = list.cities.map(city => city.key);
const CITY_KEYS = new Set(CITIES);
const ACTIVE = "EXISTS (SELECT 1 FROM members WHERE id = ? AND device_hash = ? AND status = 'active')";
const POST = `SELECT p.id, p.member_id, p.city, p.title, p.note, p.points, p.distance_m, p.created_at, m.nickname
  FROM board_posts p LEFT JOIN members m ON m.id = p.member_id`;

/** Board statements for createSqlStore. Every write runs only while the member is active and holds its device. */
export function boardStore(db) {
  const q = (sql, ...args) => db.prepare(sql).bind(...args);
  return {
    boardCities: async () => (await q('SELECT city, count(*) AS count FROM board_posts WHERE hidden = 0 GROUP BY city').all()).results,
    boardPage: async (city, before, limit) => (await (before
      ? q(`${POST} WHERE p.city = ? AND p.hidden = 0 AND (p.created_at, p.id) < (?, ?)
        ORDER BY p.created_at DESC, p.id DESC LIMIT ?`, city, before.at, before.id, limit)
      : q(`${POST} WHERE p.city = ? AND p.hidden = 0 ORDER BY p.created_at DESC, p.id DESC LIMIT ?`, city, limit)).all()).results,
    boardPost: id => q(`${POST} WHERE p.id = ? AND p.hidden = 0`, id).first(),
    // The daily count is part of the insert, so posts sent together cannot get past the limit.
    addBoardPost: (member, post, since) => q(`INSERT INTO board_posts (id, member_id, city, title, note, points, distance_m, created_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${ACTIVE} AND (SELECT count(*) FROM board_posts WHERE member_id = ? AND created_at >= ?) < ?
      RETURNING id, member_id, city, title, note, points, distance_m, created_at`,
    post.id, member.id, post.city, post.title, post.note, JSON.stringify(post.points), post.distanceM, post.createdAt,
    member.id, member.device_hash, member.id, since, DAILY_POSTS).first(),
    removeBoardPost: async (member, id) => {
      const [, removed] = await db.batch([
        q(`DELETE FROM board_reports WHERE post_id = ? AND EXISTS (SELECT 1 FROM board_posts WHERE id = ? AND member_id = ?) AND ${ACTIVE}`,
          id, id, member.id, member.id, member.device_hash),
        q(`DELETE FROM board_posts WHERE id = ? AND member_id = ? AND ${ACTIVE}`, id, member.id, member.id, member.device_hash),
      ]);
      return removed.meta.changes > 0;
    },
    // One report per member and post: sending it again keeps the first. True once this member has reported it.
    reportBoardPost: async (member, id, reason, now) => {
      await q(`INSERT INTO board_reports (post_id, member_id, reason, at) SELECT ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM board_posts WHERE id = ? AND hidden = 0 AND member_id <> ?) AND ${ACTIVE}
        ON CONFLICT(post_id, member_id) DO NOTHING`, id, member.id, reason, now, id, member.id, member.id, member.device_hash).run();
      return !!(await q('SELECT 1 AS ok FROM board_reports WHERE post_id = ? AND member_id = ?', id, member.id).first());
    },
  };
}

const rad = degrees => degrees * Math.PI / 180;

/** Great-circle length of a path of [lat, lng] points, in metres. */
export function pathLength(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const [lat1, lng1] = points[i - 1], [lat2, lng2] = points[i];
    const h = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
    total += 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(Math.min(1, h)));
  }
  return total;
}

/** 2 to 60 [lat, lng] pairs inside South Korea's box, rounded to 5 decimals (about 1 m), repeats in a row dropped. */
function coursePoints(value) {
  if (!Array.isArray(value) || value.length < 2 || value.length > 60) return null;
  const points = [];
  for (const point of value) {
    if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite)) return null;
    const [lat, lng] = point.map(number => Math.round(number * 1e5) / 1e5);
    if (lat < 33 || lat > 39 || lng < 124 || lng > 132) return null;
    const last = points.at(-1);
    if (!last || last[0] !== lat || last[1] !== lng) points.push([lat, lng]);
  }
  return points.length >= 2 ? points : null;
}

/** The post in a member's request, or null. The length is computed here and must be 100 m to 300 km. */
export function readPost(input) {
  const title = cleanText(input.title, 2, 40);
  const note = input.note == null ? '' : cleanText(input.note, 0, 500, true);
  const points = coursePoints(input.points);
  if (!CITY_KEYS.has(input.city) || !title || note === null || !points) return null;
  const distanceM = Math.round(pathLength(points));
  if (distanceM < 100 || distanceM > 300_000) return null;
  return { city: input.city, title, note, points, distanceM };
}

/**
 * The course suggestion board, for members only. The relay authorizes the member first; `match` gives the
 * handler for a board request, or null when the path and method are not a board route.
 */
export function createBoard({ store, clock }) {
  const fail = (status, error) => sendJson(status, { error });

  async function view(row, member) {
    return {
      id: row.id, city: row.city, title: row.title, note: row.note, points: JSON.parse(row.points), distanceM: row.distance_m,
      nickname: row.nickname ?? '',
      // Stable per author and not reversible, so the app can hide an author without learning the member ID.
      authorKey: (await sha256(`board-author\n${row.member_id}`)).slice(0, 16),
      mine: row.member_id === member.id, createdAt: row.created_at,
    };
  }

  // A write changed nothing: the member may have left, been suspended or replaced its phone since it was authorized.
  async function refused(member, status, error) {
    const current = await store.memberByDevice(member.device_hash);
    if (current?.id !== member.id) return fail(401, 'not_registered');
    if (current.status !== 'active') return fail(403, 'suspended');
    return fail(status, error);
  }

  async function cities() {
    const counts = new Map((await store.boardCities()).map(row => [row.city, row.count]));
    return sendJson(200, { cities: CITIES.filter(city => counts.has(city)).map(city => ({ city, count: counts.get(city) })) });
  }

  async function page(url, member) {
    const keys = [...url.searchParams.keys()];
    const city = url.searchParams.get('city');
    const before = url.searchParams.get('before');
    const cursor = before === null ? null : CURSOR.exec(before);
    if (keys.some(key => key !== 'city' && key !== 'before') || new Set(keys).size !== keys.length ||
        !CITY_KEYS.has(city) || (before !== null && !cursor)) return fail(400, 'bad_request');
    const rows = await store.boardPage(city, cursor && { at: Number(cursor[1]), id: cursor[2] }, PAGE + 1);
    const shown = rows.slice(0, PAGE);
    const last = shown.at(-1);
    return sendJson(200, {
      posts: await Promise.all(shown.map(row => view(row, member))),
      next: rows.length > PAGE ? `${last.created_at}-${last.id}` : null,
    });
  }

  async function read(id, member) {
    const row = await store.boardPost(id);
    return row ? sendJson(200, { post: await view(row, member) }) : fail(404, 'not_found');
  }

  async function create(request, member) {
    const body = await readJson(request, BODY_LIMIT);
    if (body.error) return fail(body.error, 'invalid_request');
    const post = readPost(body.value);
    if (!post) return fail(400, 'bad_request');
    const now = clock();
    const since = now - ((now + KST) % DAY); // start of today in KST
    const row = await store.addBoardPost(member, { ...post, id: randomHex(8), createdAt: now }, since);
    if (!row) return refused(member, 429, 'board_quota');
    return sendJson(201, { post: await view({ ...row, nickname: member.nickname }, member) });
  }

  async function remove(id, member) {
    return (await store.removeBoardPost(member, id)) ? sendJson(200, { ok: true }) : refused(member, 404, 'not_found');
  }

  async function report(request, id, member) {
    const body = await readJson(request);
    if (body.error) return fail(body.error, 'invalid_request');
    if (!REASONS.has(body.value.reason)) return fail(400, 'bad_request');
    const post = await store.boardPost(id);
    if (!post) return fail(404, 'not_found');
    if (post.member_id === member.id) return fail(400, 'bad_request');
    if (await store.reportBoardPost(member, id, body.value.reason, clock())) return sendJson(200, { ok: true });
    return refused(member, 404, 'not_found');
  }

  function match(request, url) {
    const { method } = request;
    const plain = url.search === '';
    if (url.pathname === '/v1/board/cities') return method === 'GET' && plain ? () => cities() : null;
    if (url.pathname === '/v1/board/posts') {
      if (method === 'GET') return member => page(url, member);
      return method === 'POST' && plain ? member => create(request, member) : null;
    }
    const post = /^\/v1\/board\/posts\/([a-f0-9]{16})(\/report)?$/.exec(url.pathname);
    if (!post || !plain) return null;
    const id = post[1];
    if (post[2]) return method === 'POST' ? member => report(request, id, member) : null;
    if (method === 'GET') return member => read(id, member);
    return method === 'DELETE' ? member => remove(id, member) : null;
  }

  return { match };
}
