import { UpstreamError } from './its-provider.mjs';
import {
  kstMonth, memberRemoval, normalizeInvite, normalizeNickname, randomHex, readJson, readLimits, sendJson, sha256,
} from './shared.mjs';

const FIVE_MINUTES = 300_000;
const HOUR = 3600_000;
const DEVICE_TOKEN = /^[a-f0-9]{64}$/;
const isUniqueViolation = error => /UNIQUE constraint failed/i.test(String(error?.message ?? error));

/**
 * Relay state in SQL (server/migrations). `db` is a Cloudflare D1 binding, or the local SQLite in
 * server/local-d1.mjs, which offers the same prepare → bind → first/all/run and batch calls.
 */
export function createSqlStore(db) {
  if (typeof db?.prepare !== 'function' || typeof db?.batch !== 'function') throw new Error('Bind the relay database as DB');
  const q = (sql, ...args) => db.prepare(sql).bind(...args);
  return {
    limits: () => readLimits(db),
    memberByDevice: deviceHash => q(`SELECT id, nickname, status, monthly_limit, created_at FROM members
      WHERE device_hash = ?`, deviceHash).first(),
    touch: (id, now) => q('UPDATE members SET last_seen_at = ? WHERE id = ? AND (last_seen_at IS NULL OR last_seen_at < ?)',
      now, id, now - HOUR).run(),
    invite: codeHash => q(`SELECT member_id, expires_at, used_at, used_by, used_device, revoked_at FROM invites
      WHERE code_hash = ?`, codeHash).first(),
    // The claim and the insert commit together; the insert runs only if this request made the claim.
    join: (codeHash, deviceHash, id, nickname, now) => db.batch([
      q(`UPDATE invites SET used_at = ?, used_device = ?, used_by = ? WHERE code_hash = ? AND member_id IS NULL
        AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ?`, now, deviceHash, id, codeHash, now),
      q(`INSERT INTO members (id, nickname, device_hash, status, created_at, last_seen_at)
        SELECT ?, ?, ?, 'active', ?, ? WHERE EXISTS (SELECT 1 FROM invites WHERE code_hash = ? AND used_by = ? AND used_device = ?)`,
        id, nickname, deviceHash, now, now, codeHash, id, deviceHash),
    ]),
    replaceDevice: (codeHash, deviceHash, id, now) => db.batch([
      q(`UPDATE invites SET used_at = ?, used_device = ?, used_by = member_id WHERE code_hash = ? AND member_id = ?
        AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ?`, now, deviceHash, codeHash, id, now),
      q(`UPDATE members SET device_hash = ?, last_seen_at = ? WHERE id = ?
        AND EXISTS (SELECT 1 FROM invites WHERE code_hash = ? AND used_at = ? AND used_device = ?)`,
        deviceHash, now, id, codeHash, now, deviceHash),
    ]),
    rename: (id, nickname) => q('UPDATE members SET nickname = ? WHERE id = ?', nickname, id).run(),
    remove: id => db.batch(memberRemoval(db, id)),
    usage: async (id, month) => (await q('SELECT calls FROM member_usage WHERE member_id = ? AND month = ?', id, month).first())?.calls ?? 0,
    spendMember: async (id, month, limit) => (await q(`INSERT INTO member_usage (member_id, month, calls)
      SELECT ?, ?, 1 WHERE ? > 0
      ON CONFLICT(member_id, month) DO UPDATE SET calls = calls + 1 WHERE calls < ? RETURNING calls`,
      id, month, limit, limit).first()) != null,
    refundMember: (id, month) => q('UPDATE member_usage SET calls = calls - 1 WHERE member_id = ? AND month = ? AND calls > 0',
      id, month).run(),
    spendIts: async (month, limit) => (await q(`INSERT INTO quotas (month, calls) SELECT ?, 1 WHERE ? > 0
      ON CONFLICT(month) DO UPDATE SET calls = calls + 1 WHERE calls < ? RETURNING calls`, month, limit, limit).first()) != null,
    cached: async (courseId, now) => {
      const row = await q('SELECT readings FROM traffic_cache WHERE course_id = ? AND expires > ?', courseId, now).first();
      return row ? JSON.parse(row.readings) : null;
    },
    saveCache: (courseId, readings, expires) => q(`INSERT INTO traffic_cache (course_id, readings, expires) VALUES (?, ?, ?)
      ON CONFLICT(course_id) DO UPDATE SET readings = excluded.readings, expires = excluded.expires`,
      courseId, JSON.stringify(readings), expires).run(),
  };
}

const errorStatus = { quota: 429, member_quota: 429, timeout: 504 };

/**
 * Members ask for live traffic by course ID. They join with an invite code from the admin page and
 * then authorize with their device token. The ITS key stays here; calls are counted per KST month
 * for the whole relay and per member, and a course's readings are reused for 5 minutes.
 */
export function createTrafficRelay({ store, courses, queryIts, clock = Date.now }) {
  async function view(member, now) {
    const month = kstMonth(now);
    const limits = await store.limits();
    return {
      nickname: member.nickname, status: member.status, joinedAt: member.created_at, month,
      used: await store.usage(member.id, month), monthlyLimit: member.monthly_limit ?? limits.member,
    };
  }

  // No in-memory sharing of a request in flight: Workers do not let one request wait on another's I/O.
  // The 5-minute reuse lives in SQL, so it also holds across Worker instances and restarts.
  async function load(courseId, course, member) {
    const now = clock();
    const cached = await store.cached(courseId, now);
    if (cached) return cached;
    const month = kstMonth(now);
    const limits = await store.limits();
    if (!(await store.spendMember(member.id, month, member.monthly_limit ?? limits.member))) throw new UpstreamError('member_quota');
    if (!(await store.spendIts(month, limits.its))) {
      await store.refundMember(member.id, month).catch(() => undefined);
      throw new UpstreamError('quota');
    }
    const readings = await queryIts(course);
    // The call is already counted; a failed cache write must not throw the readings away.
    await store.saveCache(courseId, readings, clock() + FIVE_MINUTES).catch(() => undefined);
    return readings;
  }

  async function join(request) {
    const body = await readJson(request);
    if (body.error) return sendJson(body.error, { error: 'invalid_request' });
    const { invite, deviceToken, nickname: offeredName } = body.value;
    if (typeof deviceToken !== 'string' || !DEVICE_TOKEN.test(deviceToken)) return sendJson(400, { error: 'invalid_request' });
    const code = normalizeInvite(invite);
    if (!code) return sendJson(401, { error: 'invite_rejected' });
    const now = clock();
    const [codeHash, deviceHash] = await Promise.all([sha256(code), sha256(deviceToken)]);
    const row = await store.invite(codeHash);
    if (!row) return sendJson(401, { error: 'invite_rejected' });

    if (row.used_at == null) {
      if (row.revoked_at != null || row.expires_at <= now) return sendJson(401, { error: 'invite_rejected' });
      if (await store.memberByDevice(deviceHash)) return sendJson(409, { error: 'device_in_use' });
      try {
        if (row.member_id == null) {
          const nickname = normalizeNickname(offeredName);
          if (!nickname) return sendJson(400, { error: 'invalid_nickname' });
          await store.join(codeHash, deviceHash, randomHex(8), nickname, now);
        } else {
          await store.replaceDevice(codeHash, deviceHash, row.member_id, now);
        }
      } catch (error) {
        if (isUniqueViolation(error)) return sendJson(409, { error: 'device_in_use' });
        throw error;
      }
    }
    // Whatever happened above, or in an earlier attempt whose response was lost: the code now
    // belongs to this device only if it recorded this device and the member holds this device.
    const [claim, member] = await Promise.all([store.invite(codeHash), store.memberByDevice(deviceHash)]);
    if (!member || claim?.used_device !== deviceHash || claim.used_by !== member.id) return sendJson(401, { error: 'invite_rejected' });
    return sendJson(200, { member: await view(member, now) });
  }

  async function handle(request) {
    try {
      const url = new URL(request.url);
      const path = url.pathname + url.search;
      if (path === '/v1/members') return request.method === 'POST' ? join(request) : sendJson(404, { error: 'not_found' });

      const route = /^\/v1\/(me|traffic\/([A-Za-z0-9-]{1,64}))$/.exec(path);
      const allowed = route?.[1] === 'me' ? ['GET', 'PATCH', 'DELETE'] : ['GET'];
      if (!route || !allowed.includes(request.method)) return sendJson(404, { error: 'not_found' });
      const credential = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('authorization') ?? '')?.[1];
      const member = credential ? await store.memberByDevice(await sha256(credential)) : null;
      if (!member) return sendJson(401, { error: 'not_registered' });
      const now = clock();
      await store.touch(member.id, now).catch(() => undefined);

      if (route[1] === 'me') {
        if (request.method === 'DELETE') {
          await store.remove(member.id);
          return sendJson(200, { deleted: true });
        }
        if (request.method === 'PATCH') {
          const body = await readJson(request);
          if (body.error) return sendJson(body.error, { error: 'invalid_request' });
          const nickname = normalizeNickname(body.value.nickname);
          if (!nickname) return sendJson(400, { error: 'invalid_nickname' });
          await store.rename(member.id, nickname);
          member.nickname = nickname;
        }
        return sendJson(200, { member: await view(member, now) });
      }

      if (member.status !== 'active') return sendJson(403, { error: 'suspended' });
      const course = courses.get(route[2]);
      if (!course) return sendJson(404, { error: 'not_found' });
      return sendJson(200, { readings: await load(route[2], course, member) });
    } catch (error) {
      const kind = error instanceof UpstreamError ? error.kind : 'unavailable';
      return sendJson(errorStatus[kind] ?? 502, { error: kind });
    }
  }

  return { handle };
}
