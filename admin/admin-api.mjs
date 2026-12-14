import {
  kstMonth, memberRemoval, newInviteCode, normalizeInvite, normalizeNickname, randomHex, readJson, readLimits,
  sameDigest, sendJson, sha256,
} from '../server/shared.mjs';

const MINUTE = 60_000;
const DAY = 86_400_000;
const SESSION_MS = 8 * 60 * MINUTE;
const EVENT_DAYS = 180;
const FAILURE_WINDOW = 10 * MINUTE;
const MAX_FAILURES = 10;
const COOKIE = '__Host-st_admin';
const ADMIN_KEY = /^[A-Za-z0-9_-]{32,256}$/;
const MEMBER_ID = /^[a-f0-9]{16}$/;
const POST_ID = /^[a-f0-9]{16}$/;
const CODE_HASH = /^[a-f0-9]{64}$/;
// Board views: reported is the moderation queue (reported posts still shown to members).
const BOARD_FILTERS = {
  reported: 'WHERE p.hidden = 0 GROUP BY p.id HAVING reports > 0',
  hidden: 'WHERE p.hidden = 1 GROUP BY p.id',
  all: 'GROUP BY p.id',
};
const securityHeaders = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' };

const reply = (status, body, headers = {}) => sendJson(status, body, { ...securityHeaders, ...headers });
const isLimit = (value, max) => Number.isInteger(value) && value >= 0 && value <= max;

/** A memo for an invite: up to 40 characters, no control characters or U+FFFD. Empty is allowed. */
function cleanMemo(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') return null;
  const memo = value.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (Array.from(memo).length > 40 || /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ufffd]/.test(memo)) return null;
  return memo;
}

function sessionToken(request) {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [name, value] = part.trim().split('=');
    if (name === COOKIE && /^[a-f0-9]{64}$/.test(value ?? '')) return value;
  }
  return null;
}

/**
 * The admin API, served only by the admin Worker (admin/wrangler.jsonc), never by the relay.
 * One admin key (a Cloudflare secret) opens an 8-hour session cookie. State changes also need the
 * X-Requested-With header and a same-origin Origin, which a form or page on another site cannot send.
 */
export function createAdminApi({ db, adminKey, clock = Date.now }) {
  if (typeof db?.prepare !== 'function' || typeof db?.batch !== 'function') throw new Error('Bind the database as DB');
  const key = typeof adminKey === 'string' ? adminKey.trim() : '';
  if (!ADMIN_KEY.test(key)) throw new Error('Set ADMIN_KEY to 32 or more letters, digits, - or _');
  const q = (sql, ...args) => db.prepare(sql).bind(...args);
  const event = (action, { memberId = null, codeHash = null, detail = '' } = {}) =>
    q('INSERT INTO admin_events (at, action, member_id, code_hash, detail) VALUES (?, ?, ?, ?, ?)',
      clock(), action, memberId, codeHash, detail);
  const log = (action, about) => event(action, about).run();

  async function signedIn(request) {
    const token = sessionToken(request);
    if (!token) return false;
    return !!(await q('SELECT 1 AS ok FROM admin_sessions WHERE token_hash = ? AND expires_at > ?', await sha256(token), clock()).first());
  }

  async function login(request) {
    const now = clock();
    const windowStart = now - (now % FAILURE_WINDOW);
    // Counted per connecting address, so a stranger's guesses cannot lock the admin out. The address is
    // stored only inside a hash keyed with the admin key. Every attempt takes a slot before the key is
    // checked, in one statement, so attempts sent together cannot all slip under the limit; a right key
    // gives its slot back.
    const bucket = await sha256(`${key}\n${windowStart}\n${request.headers.get('cf-connecting-ip') ?? 'local'}`);
    const [, taken] = await db.batch([
      q('DELETE FROM admin_login_failures WHERE window_start < ?', windowStart),
      q(`INSERT INTO admin_login_failures (bucket, window_start, count) VALUES (?, ?, 1)
        ON CONFLICT(bucket) DO UPDATE SET count = count + 1 WHERE count < ? RETURNING count`, bucket, windowStart, MAX_FAILURES),
    ]);
    if (!taken.results.length) return reply(429, { error: 'too_many_attempts' });
    const body = await readJson(request);
    if (body.error) return reply(body.error, { error: 'invalid_request' });
    const offered = body.value.key;
    if (typeof offered !== 'string' || !sameDigest(await sha256(offered.trim()), await sha256(key))) {
      return reply(401, { error: 'wrong_key' });
    }
    const token = randomHex(32);
    await db.batch([
      q('UPDATE admin_login_failures SET count = count - 1 WHERE bucket = ? AND count > 0', bucket),
      q('DELETE FROM admin_sessions WHERE expires_at <= ?', now),
      q('DELETE FROM admin_events WHERE at < ?', now - EVENT_DAYS * DAY),
      q('INSERT INTO admin_sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)', await sha256(token), now, now + SESSION_MS),
      event('login'),
    ]);
    return reply(200, { signedIn: true }, {
      'Set-Cookie': `${COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${SESSION_MS / 1000}`,
    });
  }

  async function logout(request) {
    const token = sessionToken(request);
    if (token) await q('DELETE FROM admin_sessions WHERE token_hash = ?', await sha256(token)).run();
    return reply(200, { signedIn: false }, { 'Set-Cookie': `${COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0` });
  }

  async function overview() {
    const now = clock();
    const month = kstMonth(now);
    const [limits, its, statuses, pending, cache, board, events] = await Promise.all([
      readLimits(db),
      q('SELECT calls FROM quotas WHERE month = ?', month).first(),
      q('SELECT status, count(*) AS n FROM members GROUP BY status').all(),
      q('SELECT count(*) AS n FROM invites WHERE used_at IS NULL AND revoked_at IS NULL AND expires_at > ?', now).first(),
      q('SELECT count(*) AS n FROM traffic_cache WHERE expires > ?', now).first(),
      q(`SELECT count(*) AS posts, coalesce(sum(EXISTS (SELECT 1 FROM board_reports r WHERE r.post_id = p.id)), 0) AS reported
        FROM board_posts p WHERE p.hidden = 0`).first(),
      q(`SELECT e.at, e.action, e.detail, e.member_id IS NOT NULL AS about_member, m.nickname, i.memo
        FROM admin_events e LEFT JOIN members m ON m.id = e.member_id LEFT JOIN invites i ON i.code_hash = e.code_hash
        ORDER BY e.id DESC LIMIT 30`).all(),
    ]);
    const count = status => statuses.results.find(row => row.status === status)?.n ?? 0;
    return reply(200, {
      month, its: { used: its?.calls ?? 0, limit: limits.its }, memberDefaultLimit: limits.member,
      members: { active: count('active'), suspended: count('suspended') }, pendingInvites: pending.n,
      liveCacheEntries: cache.n, boardPosts: board.posts, boardReported: board.reported, events: events.results.map(row => ({
        at: row.at, action: row.action, detail: row.detail,
        target: row.nickname || row.memo || (row.about_member ? '삭제된 회원' : ''),
      })),
    });
  }

  async function members() {
    const month = kstMonth(clock());
    const [limits, { results }] = await Promise.all([readLimits(db), q(`SELECT m.id, m.nickname, m.status, m.monthly_limit,
      m.created_at, m.last_seen_at, m.device_hash IS NOT NULL AS has_device, COALESCE(u.calls, 0) AS used
      FROM members m LEFT JOIN member_usage u ON u.member_id = m.id AND u.month = ? ORDER BY m.created_at DESC`, month).all()]);
    return reply(200, { month, members: results.map(row => ({
      id: row.id, nickname: row.nickname, status: row.status, monthlyLimit: row.monthly_limit,
      effectiveLimit: row.monthly_limit ?? limits.member, used: row.used, joinedAt: row.created_at,
      lastSeenAt: row.last_seen_at, hasDevice: !!row.has_device,
    })) });
  }

  async function invites() {
    const now = clock();
    const { results } = await q(`SELECT i.code_hash, i.member_id, i.memo, i.created_at, i.expires_at, i.used_at, i.revoked_at,
      used.nickname AS used_by_name, target.nickname AS target_name
      FROM invites i LEFT JOIN members used ON used.id = i.used_by LEFT JOIN members target ON target.id = i.member_id
      ORDER BY i.created_at DESC LIMIT 100`).all();
    return reply(200, { invites: results.map(row => ({
      id: row.code_hash, kind: row.member_id ? 'device' : 'join', memo: row.memo, target: row.target_name,
      createdAt: row.created_at, expiresAt: row.expires_at, usedAt: row.used_at, usedBy: row.used_by_name,
      state: row.used_at != null ? 'used' : row.revoked_at != null ? 'revoked' : row.expires_at <= now ? 'expired' : 'pending',
    })) });
  }

  /**
   * Stores only the code's hash and returns the code once. `before` runs in the same transaction. A
   * device code is stored only while its member exists, so one issued as the member leaves is not kept.
   */
  async function issue(input, { memberId = null, memo = '', action, before = [] }) {
    const days = input.days ?? 7;
    if (!Number.isInteger(days) || days < 1 || days > 30) return reply(400, { error: 'invalid_days' });
    const code = newInviteCode();
    const codeHash = await sha256(normalizeInvite(code));
    const now = clock();
    const stored = await db.batch([
      ...before,
      q(`INSERT INTO invites (code_hash, member_id, memo, created_at, expires_at)
        SELECT ?, ?, ?, ?, ? WHERE ? IS NULL OR EXISTS (SELECT 1 FROM members WHERE id = ?)`,
      codeHash, memberId, memo, now, now + days * DAY, memberId, memberId),
      q(`INSERT INTO admin_events (at, action, member_id, code_hash, detail)
        SELECT ?, ?, ?, ?, '' WHERE EXISTS (SELECT 1 FROM invites WHERE code_hash = ?)`, now, action, memberId, codeHash, codeHash),
    ]);
    if (!stored.at(-2).meta.changes) return reply(404, { error: 'not_found' });
    return reply(201, { code, expiresAt: now + days * DAY });
  }

  async function createInvite(input) {
    const memo = cleanMemo(input.memo);
    if (memo === null) return reply(400, { error: 'invalid_memo' });
    return issue(input, { memo, action: 'invite_created' });
  }

  // One pending device code per member: a new one cancels the last, so an old code cannot move the
  // member to yet another phone after the new one was used.
  async function deviceCode(id, input) {
    if (!(await q('SELECT 1 AS ok FROM members WHERE id = ?', id).first())) return reply(404, { error: 'not_found' });
    return issue(input, { memberId: id, action: 'device_code_created', before: [
      q('UPDATE invites SET revoked_at = ? WHERE member_id = ? AND used_at IS NULL AND revoked_at IS NULL', clock(), id),
    ] });
  }

  async function revokeInvite(id) {
    const now = clock();
    const { meta } = await q(`UPDATE invites SET revoked_at = ? WHERE code_hash = ? AND used_at IS NULL AND revoked_at IS NULL
      AND expires_at > ?`, now, id, now).run();
    if (!meta.changes) return reply(409, { error: 'not_pending' });
    await log('invite_revoked', { codeHash: id });
    return reply(200, { revoked: true });
  }

  async function updateMember(id, input) {
    if (!(await q('SELECT 1 AS ok FROM members WHERE id = ?', id).first())) return reply(404, { error: 'not_found' });
    const changes = [];
    if ('status' in input) {
      if (!['active', 'suspended'].includes(input.status)) return reply(400, { error: 'invalid_status' });
      changes.push(['status', input.status]);
    }
    if ('monthlyLimit' in input) {
      if (input.monthlyLimit !== null && !isLimit(input.monthlyLimit, 1000)) return reply(400, { error: 'invalid_limit' });
      changes.push(['monthly_limit', input.monthlyLimit]);
    }
    if ('nickname' in input) {
      const nickname = normalizeNickname(input.nickname);
      if (!nickname) return reply(400, { error: 'invalid_nickname' });
      changes.push(['nickname', nickname]);
    }
    if (!changes.length) return reply(400, { error: 'invalid_request' });
    await q(`UPDATE members SET ${changes.map(([column]) => `${column} = ?`).join(', ')} WHERE id = ?`,
      ...changes.map(([, value]) => value), id).run();
    await log('member_updated', { memberId: id, detail: changes.map(([column, value]) =>
      column === 'nickname' ? column : `${column}=${value ?? 'default'}`).join(', ') });
    return reply(200, { updated: true });
  }

  async function deleteMember(id) {
    if (!(await q('SELECT 1 AS ok FROM members WHERE id = ?', id).first())) return reply(404, { error: 'not_found' });
    await db.batch([...memberRemoval(db, id), event('member_deleted', { memberId: id })]);
    return reply(200, { deleted: true });
  }

  async function board(url) {
    const filter = url.searchParams.get('filter') ?? 'reported';
    if ([...url.searchParams.keys()].some(name => name !== 'filter') || !Object.hasOwn(BOARD_FILTERS, filter)) {
      return reply(400, { error: 'invalid_request' });
    }
    const { results } = await q(`SELECT p.id, p.city, p.title, p.note, p.points, p.distance_m, p.member_id, p.created_at,
      p.hidden, m.nickname, count(r.post_id) AS reports, group_concat(r.reason) AS reasons
      FROM board_posts p LEFT JOIN members m ON m.id = p.member_id LEFT JOIN board_reports r ON r.post_id = p.id
      ${BOARD_FILTERS[filter]} ORDER BY reports DESC, p.created_at DESC LIMIT 100`).all();
    return reply(200, { posts: results.map(row => {
      const reasons = {};
      for (const reason of row.reasons?.split(',') ?? []) reasons[reason] = (reasons[reason] ?? 0) + 1;
      return {
        id: row.id, city: row.city, title: row.title, note: row.note, pointCount: JSON.parse(row.points).length,
        distanceM: row.distance_m, memberId: row.member_id, nickname: row.nickname ?? '', createdAt: row.created_at,
        hidden: row.hidden === 1, reports: row.reports, reasons,
      };
    }) });
  }

  // The log points at the author and names the post by ID only, never by title or nickname.
  async function setPostHidden(id, input) {
    if (typeof input.hidden !== 'boolean') return reply(400, { error: 'invalid_request' });
    const post = await q('SELECT member_id FROM board_posts WHERE id = ?', id).first();
    if (!post) return reply(404, { error: 'not_found' });
    await db.batch([q('UPDATE board_posts SET hidden = ? WHERE id = ?', input.hidden ? 1 : 0, id),
      event(input.hidden ? 'board_hide' : 'board_show', { memberId: post.member_id, detail: id })]);
    return reply(200, { updated: true });
  }

  async function deletePost(id) {
    const post = await q('SELECT member_id FROM board_posts WHERE id = ?', id).first();
    if (!post) return reply(404, { error: 'not_found' });
    await db.batch([q('DELETE FROM board_reports WHERE post_id = ?', id), q('DELETE FROM board_posts WHERE id = ?', id),
      event('board_delete', { memberId: post.member_id, detail: id })]);
    return reply(200, { deleted: true });
  }

  async function updateSettings(input) {
    const { itsMonthlyLimit: its, memberMonthlyLimit: member } = input;
    if (!isLimit(its, 100_000) || !isLimit(member, 1000)) return reply(400, { error: 'invalid_limit' });
    const upsert = 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value';
    await db.batch([q(upsert, 'its_monthly_limit', its), q(upsert, 'member_monthly_limit', member)]);
    await log('settings_updated', { detail: `ITS ${its} · member ${member}` });
    return reply(200, { updated: true });
  }

  async function route(request) {
    const url = new URL(request.url);
    const path = url.pathname + url.search;
    const { method } = request;
    // Browsers send Origin with every non-GET fetch, same-origin included; a missing one is refused.
    if (method !== 'GET' && method !== 'HEAD' &&
        (request.headers.get('x-requested-with') !== 'speed-tour-admin' || request.headers.get('origin') !== url.origin)) {
      return reply(403, { error: 'forbidden' });
    }
    if (path === '/api/session') {
      if (method === 'POST') return login(request);
      if (method === 'DELETE') return logout(request);
      if (method === 'GET') return reply(200, { signedIn: await signedIn(request) });
      return reply(404, { error: 'not_found' });
    }
    if (!(await signedIn(request))) return reply(401, { error: 'signed_out' });

    const body = async () => {
      const read = await readJson(request);
      return read.error ? reply(read.error, { error: 'invalid_request' }) : read.value;
    };
    const withBody = async work => {
      const input = await body();
      return input instanceof Response ? input : work(input);
    };
    if (path === '/api/overview' && method === 'GET') return overview();
    if (path === '/api/members' && method === 'GET') return members();
    if (path === '/api/invites' && method === 'GET') return invites();
    if (path === '/api/invites' && method === 'POST') return withBody(createInvite);
    if (path === '/api/settings' && method === 'PUT') return withBody(updateSettings);
    const member = /^\/api\/members\/([a-f0-9]+)(\/device-code)?$/.exec(path);
    if (member && MEMBER_ID.test(member[1])) {
      if (member[2] && method === 'POST') return withBody(input => deviceCode(member[1], input));
      if (!member[2] && method === 'PATCH') return withBody(input => updateMember(member[1], input));
      if (!member[2] && method === 'DELETE') return deleteMember(member[1]);
    }
    const invite = /^\/api\/invites\/([a-f0-9]+)$/.exec(path);
    if (invite && CODE_HASH.test(invite[1]) && method === 'DELETE') return revokeInvite(invite[1]);
    if (url.pathname === '/api/board' && method === 'GET') return board(url);
    const post = /^\/api\/board\/([a-f0-9]+)$/.exec(path);
    if (post && POST_ID.test(post[1])) {
      if (method === 'PATCH') return withBody(input => setPostHidden(post[1], input));
      if (method === 'DELETE') return deletePost(post[1]);
    }
    return reply(404, { error: 'not_found' });
  }

  async function handle(request) {
    try {
      // Awaited here so a rejection anywhere in a route becomes a JSON error, not an uncaught one.
      return await route(request);
    } catch {
      return reply(502, { error: 'unavailable' });
    }
  }

  return { handle };
}
