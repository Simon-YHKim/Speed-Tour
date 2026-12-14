import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { getRandomBytesAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import { fetchMember, joinMember, leaveMember, memberStatus, renameMember } from './member';

jest.mock('expo-crypto', () => ({ getRandomBytesAsync: jest.fn() }));
jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only', getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn(),
}));

const address = 'https://relay.example.test';
const credential = '13'.repeat(32);
const invite = 'ABCD-EFGH-JKMN-PQRS';
const info = { nickname: '레인', status: 'active', joinedAt: 1, month: '2026-12', used: 0, monthlyLimit: 30 };
const endpointEnvBefore = process.env.EXPO_PUBLIC_ITS_RELAY_URL;
let stored: string | null;
let network: jest.SpiedFunction<typeof fetch>;

beforeEach(() => {
  jest.clearAllMocks();
  process.env.EXPO_PUBLIC_ITS_RELAY_URL = address;
  stored = null;
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async () => stored);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (_key, value) => { stored = value; });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async () => { stored = null; });
  jest.mocked(getRandomBytesAsync).mockResolvedValue(new Uint8Array(32).fill(19));
  network = jest.spyOn(globalThis, 'fetch');
});
afterEach(() => {
  jest.restoreAllMocks();
  if (endpointEnvBefore === undefined) delete process.env.EXPO_PUBLIC_ITS_RELAY_URL;
  else process.env.EXPO_PUBLIC_ITS_RELAY_URL = endpointEnvBefore;
});
function reply(payload: unknown, status = 200) {
  return { ok: status < 300, status, json: async () => payload } as Response;
}
const sentBody = (index: number) => JSON.parse(String(network.mock.calls[index][1]?.body));

describe('membership', () => {
  it('joins with an invite and a nickname, stores only the device token and not the code', async () => {
    network.mockResolvedValueOnce(reply({ member: info }));
    await expect(joinMember(` ${invite} `, '  레인 ')).resolves.toEqual(info);
    expect(await memberStatus()).toBe('member');
    expect(network).toHaveBeenCalledWith(address + '/v1/members', expect.objectContaining({ method: 'POST' }));
    expect(sentBody(0)).toEqual({ invite: 'ABCDEFGHJKMNPQRS', deviceToken: credential, nickname: '레인' });
    expect(stored).not.toContain('ABCD');
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('member.device.v1', expect.any(String), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  });

  it('retries a lost join with the same token, treats an already-joined token as joined, and joins taps once', async () => {
    network.mockRejectedValueOnce(new Error('connection reset'))
      .mockResolvedValueOnce(reply({ error: 'device_in_use' }, 409)).mockResolvedValueOnce(reply({ member: info }));
    await expect(joinMember(invite, '레인')).rejects.toMatchObject({ kind: 'offline' });
    expect(await memberStatus()).toBe('not_member');
    const first = joinMember(invite, '레인');
    expect(joinMember(invite, '레인')).toBe(first);
    await expect(first).resolves.toEqual(info);
    expect(getRandomBytesAsync).toHaveBeenCalledTimes(1);
    expect(sentBody(1).deviceToken).toBe(sentBody(0).deviceToken);
    expect(network.mock.calls[2][0]).toBe(address + '/v1/me');
    expect(await memberStatus()).toBe('member');
  });

  it('sends no nickname for a device replacement code and reports refused codes and names', async () => {
    network.mockResolvedValueOnce(reply({ error: 'invite_rejected' }, 401))
      .mockResolvedValueOnce(reply({ error: 'invalid_nickname' }, 400)).mockResolvedValueOnce(reply({ member: info }));
    await expect(joinMember(invite, '')).rejects.toMatchObject({ kind: 'invite_rejected' });
    expect(sentBody(0)).not.toHaveProperty('nickname');
    await expect(joinMember(invite, '')).rejects.toMatchObject({ kind: 'invalid_nickname' });
    await expect(joinMember('short', '레인')).rejects.toMatchObject({ kind: 'invite_rejected' });
    await expect(joinMember(invite, '가'.repeat(21))).rejects.toMatchObject({ kind: 'invalid_nickname' });
    expect(network).toHaveBeenCalledTimes(2);
    await expect(joinMember(invite, '')).resolves.toEqual(info);
  });

  it('reads, renames and leaves with the device token, and forgets a token the server no longer knows', async () => {
    network.mockResolvedValueOnce(reply({ member: info })).mockResolvedValueOnce(reply({ member: { ...info, used: 3 } }))
      .mockResolvedValueOnce(reply({ member: { ...info, nickname: '새 이름' } })).mockResolvedValueOnce(reply({ deleted: true }));
    await joinMember(invite, '레인');
    await expect(fetchMember()).resolves.toMatchObject({ used: 3 });
    expect(network.mock.calls[1][1]?.headers).toEqual({ Authorization: 'Bearer ' + credential });
    await expect(renameMember(' 새 이름 ')).resolves.toMatchObject({ nickname: '새 이름' });
    expect(sentBody(2)).toEqual({ nickname: '새 이름' });
    await leaveMember();
    expect(network.mock.calls[3][1]?.method).toBe('DELETE');
    expect(await memberStatus()).toBe('not_member');

    network.mockResolvedValueOnce(reply({ member: info })).mockResolvedValueOnce(reply({ error: 'not_registered' }, 401));
    await joinMember(invite, '레인');
    await expect(fetchMember()).rejects.toMatchObject({ kind: 'not_member' });
    expect(await memberStatus()).toBe('not_member');
  });

  it('shows a joined device as a member whatever is typed, and leaves with the token it read first', async () => {
    network.mockResolvedValueOnce(reply({ member: info })).mockResolvedValueOnce(reply({ member: info }))
      .mockResolvedValueOnce(reply({ deleted: true }));
    await joinMember(invite, '레인');
    await expect(joinMember('', '')).resolves.toEqual(info);
    expect(network.mock.calls[1][0]).toBe(address + '/v1/me');
    // The store answers once and then fails: the server is still asked to delete this token.
    const saved = stored;
    jest.mocked(SecureStore.getItemAsync).mockImplementationOnce(async () => saved)
      .mockImplementation(async () => { throw new Error('keystore busy'); });
    await leaveMember();
    expect(network.mock.calls[2][0]).toBe(address + '/v1/me');
    expect(network.mock.calls[2][1]).toMatchObject({ method: 'DELETE', headers: { Authorization: 'Bearer ' + credential } });
  });

  it('refuses an answer that came from somewhere other than the relay', async () => {
    network.mockResolvedValueOnce({ ...reply({ member: info }), url: 'https://elsewhere.example/v1/members' } as Response)
      .mockResolvedValueOnce({ ...reply({ member: info }), redirected: true } as Response);
    await expect(joinMember(invite, '레인')).rejects.toMatchObject({ kind: 'offline' });
    await expect(joinMember(invite, '레인')).rejects.toMatchObject({ kind: 'offline' });
    expect(await memberStatus()).toBe('not_member');
  });

  it('skips the network when the build has no relay or the device has not joined', async () => {
    await expect(fetchMember()).rejects.toMatchObject({ kind: 'not_member' });
    await leaveMember();
    process.env.EXPO_PUBLIC_ITS_RELAY_URL = 'http://relay.example.test';
    expect(await memberStatus()).toBe('not_configured');
    await expect(joinMember(invite, '레인')).rejects.toMatchObject({ kind: 'not_configured' });
    expect(network).not.toHaveBeenCalled();
  });
});
