import { getRandomBytesAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import { relayAddress, RelayError, relayRequest } from './relay';

/**
 * Membership on the relay. A member joins once with an invite code from the admin page; this device
 * then holds a random 64-hex token in SecureStore. The server keeps only its hash, the nickname and
 * monthly call counts. Drive records never leave the device.
 */
const storageKey = 'member.device.v1';
const tokenFormat = /^[a-f0-9]{64}$/;
const storageOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

type Device = { endpoint: string; credential: string; registered: boolean };
export type MemberInfo = {
  nickname: string; status: 'active' | 'suspended'; joinedAt: number; month: string; used: number; monthlyLimit: number;
};
export type MemberErrorKind = 'not_configured' | 'not_member' | 'invite_rejected' | 'invalid_nickname' |
  'offline' | 'timeout' | 'upstream' | 'bad_response';

export class MemberError extends Error {
  constructor(readonly kind: MemberErrorKind) {
    super(`member ${kind}`);
  }
}

async function readDevice(endpoint: string): Promise<Device | null> {
  try {
    const raw = await SecureStore.getItemAsync(storageKey, storageOptions);
    const device = raw ? JSON.parse(raw) : null;
    return device?.endpoint === endpoint && typeof device.registered === 'boolean' &&
      typeof device.credential === 'string' && tokenFormat.test(device.credential) ? device : null;
  } catch {
    // A restored Android backup cannot decrypt the old token.
    return null;
  }
}

const saveDevice = (device: Device) => SecureStore.setItemAsync(storageKey, JSON.stringify(device), storageOptions);

/** Drops the stored token if it is still the one the server refused. */
export async function forgetMemberCredential(endpoint: string, credential: string) {
  if ((await readDevice(endpoint))?.credential === credential) {
    await SecureStore.deleteItemAsync(storageKey, storageOptions).catch(() => undefined);
  }
}

/** This device's member token, or null when the build has no relay or the device has not joined. */
export async function memberCredential() {
  const endpoint = relayAddress();
  if (!endpoint) return 'not_configured' as const;
  const device = await readDevice(endpoint);
  return device?.registered ? { endpoint, credential: device.credential } : null;
}

export async function memberStatus() {
  const found = await memberCredential();
  return found === 'not_configured' ? found : found ? 'member' as const : 'not_member' as const;
}

export const normalizeNickname = (value: string) => value.normalize('NFC').trim().replace(/\s+/g, ' ');
const validNickname = (value: string) => {
  const length = Array.from(value).length;
  return length >= 1 && length <= 20;
};

function readInfo(payload: unknown): MemberInfo {
  const member = (payload as { member?: Partial<MemberInfo> } | null)?.member;
  if (!member || typeof member.nickname !== 'string' || (member.status !== 'active' && member.status !== 'suspended') ||
      typeof member.joinedAt !== 'number' || typeof member.month !== 'string' || !Number.isInteger(member.used) ||
      !Number.isInteger(member.monthlyLimit)) throw new MemberError('bad_response');
  return member as MemberInfo;
}

async function call(endpoint: string, path: string, init: RequestInit) {
  try {
    return await relayRequest(endpoint, path, init);
  } catch (error) {
    throw new MemberError(error instanceof RelayError ? error.kind : 'offline');
  }
}

async function authorized(method: 'GET' | 'PATCH' | 'DELETE', body?: object, known?: Awaited<ReturnType<typeof memberCredential>>) {
  const found = known ?? await memberCredential();
  if (found === 'not_configured') throw new MemberError('not_configured');
  if (!found) throw new MemberError('not_member');
  const response = await call(found.endpoint, '/v1/me', {
    method, headers: { Authorization: 'Bearer ' + found.credential, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 401) {
    await forgetMemberCredential(found.endpoint, found.credential);
    throw new MemberError('not_member');
  }
  if (response.status === 400) throw new MemberError('invalid_nickname');
  if (!response.ok) throw new MemberError('upstream');
  return response.payload;
}

let joinInFlight: Promise<MemberInfo> | null = null;

/** Joins with an invite code. A device replacement code from the admin needs no nickname. */
export function joinMember(invite: string, nickname: string) {
  if (joinInFlight) return joinInFlight;
  joinInFlight = join(invite, nickname).finally(() => { joinInFlight = null; });
  return joinInFlight;
}

async function join(invite: string, nickname: string) {
  const endpoint = relayAddress();
  if (!endpoint) throw new MemberError('not_configured');
  // Already a member (an earlier attempt joined but showing it failed): show the member, whatever was typed.
  const existing = await readDevice(endpoint);
  if (existing?.registered) return fetchMember();
  const code = invite.replace(/[\s-]/g, '');
  if (!/^[0-9A-Za-z]{16}$/.test(code)) throw new MemberError('invite_rejected');
  const name = normalizeNickname(nickname);
  if (name && !validNickname(name)) throw new MemberError('invalid_nickname');
  const credential = existing?.credential ?? Array.from(await getRandomBytesAsync(32), byte =>
    byte.toString(16).padStart(2, '0')).join('');
  // Save before sending so a lost response can be retried by the same installation.
  const device = { endpoint, credential, registered: false };
  await saveDevice(device);
  const response = await call(endpoint, '/v1/members', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ invite: code, deviceToken: credential, ...(name ? { nickname: name } : {}) }),
  });
  if (response.status === 409) {
    // This token already joined in an attempt whose response was lost: it is a member.
    await saveDevice({ ...device, registered: true });
    return fetchMember();
  }
  if (response.status === 400) {
    throw new MemberError(response.payload?.error === 'invalid_nickname' ? 'invalid_nickname' : 'bad_response');
  }
  if (response.status === 401) throw new MemberError('invite_rejected');
  if (!response.ok) throw new MemberError('upstream');
  const info = readInfo(response.payload);
  await saveDevice({ ...device, registered: true });
  return info;
}

export async function fetchMember() {
  return readInfo(await authorized('GET'));
}

export async function renameMember(nickname: string) {
  const name = normalizeNickname(nickname);
  if (!validNickname(name)) throw new MemberError('invalid_nickname');
  return readInfo(await authorized('PATCH', { nickname: name }));
}

/** Leaves: the server deletes the member and its counts, and this device forgets its token. */
export async function leaveMember() {
  const found = await memberCredential();
  if (!found || found === 'not_configured') return;
  try {
    // The token read above is the one deleted on the server and then here, even if a later read fails.
    await authorized('DELETE', undefined, found);
  } catch (error) {
    if (!(error instanceof MemberError && error.kind === 'not_member')) throw error;
  }
  await forgetMemberCredential(found.endpoint, found.credential);
}
