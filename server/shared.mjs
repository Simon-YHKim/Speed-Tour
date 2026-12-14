// Helpers shared by the relay Worker (server/) and the admin Worker (admin/). Web APIs only.

const encoder = new TextEncoder();

/** SHA-256 of a string as lowercase hex. */
export async function sha256(value) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
  return toHex(bytes);
}

export function toHex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

/** `count` random bytes as lowercase hex. */
export function randomHex(count) {
  return toHex(crypto.getRandomValues(new Uint8Array(count)));
}

/** Compares two equal-format digests without stopping at the first difference. */
export function sameDigest(value, expected) {
  if (typeof value !== 'string' || typeof expected !== 'string' || value.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < value.length; i++) difference |= value.charCodeAt(i) ^ expected.charCodeAt(i);
  return difference === 0;
}

/** The KST calendar month of a millisecond timestamp, as YYYY-MM. */
export const kstMonth = now => new Date(now + 9 * 3600_000).toISOString().slice(0, 7);

// Crockford base32 without I, L, O and U: easy to read aloud and to type on a phone.
const INVITE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const INVITE_PATTERN = /^[0-9A-HJKMNP-TV-Z]{16}$/;

/** A new 16-character invite code (80 random bits), grouped as XXXX-XXXX-XXXX-XXXX for display. */
export function newInviteCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const plain = Array.from(bytes, byte => INVITE_ALPHABET[byte & 31]).join('');
  return plain.replace(/(.{4})(?!$)/g, '$1-');
}

/** Removes spaces and hyphens and upper-cases; maps the look-alikes O→0 and I/L→1. */
export function normalizeInvite(value) {
  if (typeof value !== 'string') return null;
  const plain = value.replace(/[\s-]/g, '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
  return INVITE_PATTERN.test(plain) ? plain : null;
}

/**
 * Text a member typed: NFC, trimmed, `min` to `max` characters, without control or direction-override
 * characters, and without U+FFFD, which marks text that was not valid UTF-8 on the way in. Runs of spaces
 * become one; with `lines`, line breaks stay (as \n) and are the only control character allowed.
 */
export function cleanText(value, min, max, lines = false) {
  if (typeof value !== 'string') return null;
  const text = value.normalize('NFC').replace(/\r\n?/g, '\n').trim().replace(lines ? /[^\S\n]+/g : /\s+/g, ' ');
  const length = Array.from(text).length;
  const checked = lines ? text.replace(/\n/g, '') : text;
  if (length < min || length > max || /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufffd]/.test(checked)) return null;
  return text;
}

/** A display name: 1 to 20 characters (see cleanText). */
export const normalizeNickname = value => cleanText(value, 1, 20);

const BODY_LIMIT = 1024;

/** Reads a JSON request body of at most `limit` bytes (1 KiB by default). Returns { error: 413 | 400 } or { value }. */
export async function readJson(request, limit = BODY_LIMIT) {
  if (Number(request.headers.get('content-length')) > limit) return { error: 413 };
  if (!request.body) return { error: 400 };
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => undefined);
      return { error: 413 };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const value = JSON.parse(new TextDecoder().decode(bytes));
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? { value } : { error: 400 };
  } catch {
    return { error: 400 };
  }
}

/** A JSON response that no cache keeps. */
export function sendJson(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}

/**
 * Statements that delete a member and what points at it, for D1 batch. Used by the relay (a member
 * leaving) and the admin Worker (an admin deleting), so both remove the same rows. The member's usage,
 * board posts, the reports on them and the reports it made go; the codes it used stay as counted history
 * without memo, device or member link.
 * With `deviceHash`, every statement runs only while the member still holds that device, so a request
 * from a phone that was replaced a moment ago changes nothing. Each WHERE with OR is in parentheses so
 * that guard applies to all of it.
 */
export function memberRemoval(db, id, deviceHash = null) {
  const guard = deviceHash ? ' AND EXISTS (SELECT 1 FROM members WHERE id = ? AND device_hash = ?)' : '';
  const step = (sql, ...args) => db.prepare(sql + guard).bind(...args, ...(deviceHash ? [id, deviceHash] : []));
  return [
    step('DELETE FROM board_reports WHERE (member_id = ? OR post_id IN (SELECT id FROM board_posts WHERE member_id = ?))', id, id),
    step('DELETE FROM board_posts WHERE member_id = ?', id),
    step('DELETE FROM member_usage WHERE member_id = ?', id),
    step('DELETE FROM invites WHERE member_id = ? AND used_at IS NULL', id),
    step("UPDATE invites SET memo = '', used_by = NULL, used_device = NULL WHERE (used_by = ? OR member_id = ?)", id, id),
    db.prepare('DELETE FROM members WHERE id = ?' + (deviceHash ? ' AND device_hash = ?' : ''))
      .bind(...(deviceHash ? [id, deviceHash] : [id])),
  ];
}

export const DEFAULT_LIMITS = Object.freeze({ its: 100, member: 30 });

/** The monthly limits in the settings table, with the defaults for a missing or broken row. */
export async function readLimits(db) {
  const { results } = await db.prepare('SELECT key, value FROM settings').all();
  const value = key => results.find(row => row.key === key)?.value;
  const valid = (number, max) => Number.isInteger(number) && number >= 0 && number <= max;
  return {
    its: valid(value('its_monthly_limit'), 100_000) ? value('its_monthly_limit') : DEFAULT_LIMITS.its,
    member: valid(value('member_monthly_limit'), 1000) ? value('member_monthly_limit') : DEFAULT_LIMITS.member,
  };
}
