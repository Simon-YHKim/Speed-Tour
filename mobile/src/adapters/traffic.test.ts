import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';

import { memberStatus } from './member';
import { fetchLinkSpeeds } from './traffic';

jest.mock('expo-crypto', () => ({ getRandomBytesAsync: jest.fn() }));
jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only', getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn(),
}));

const address = 'https://traffic.example.test';
const credential = '13'.repeat(32);
const endpointEnvBefore = process.env.EXPO_PUBLIC_ITS_RELAY_URL;
let stored: string | null;
let network: jest.SpiedFunction<typeof fetch>;

beforeEach(() => {
  jest.clearAllMocks();
  process.env.EXPO_PUBLIC_ITS_RELAY_URL = address;
  stored = JSON.stringify({ endpoint: address, credential, registered: true });
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async () => stored);
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async () => { stored = null; });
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

describe('member-only ITS traffic', () => {
  it('sends only the course ID and the member token and validates the readings', async () => {
    network.mockResolvedValueOnce(reply({ readings: [{ linkId: '2650024100', speedKmh: 42, createdAt: null }] }))
      .mockResolvedValueOnce(reply({ readings: [{ linkId: 'x', speedKmh: 42, createdAt: null }] }));
    await expect(fetchLinkSpeeds('SS1')).resolves.toHaveLength(1);
    expect(network).toHaveBeenLastCalledWith(address + '/v1/traffic/SS1', expect.objectContaining({
      headers: { Authorization: 'Bearer ' + credential }, redirect: 'error',
    }));
    expect(network.mock.calls[0][1]?.body).toBeUndefined();
    await expect(fetchLinkSpeeds('SS1')).rejects.toMatchObject({ kind: 'bad_response' });
  });

  it('keeps the member and relay limits, a suspension and a lost membership apart', async () => {
    network.mockResolvedValueOnce(reply({ error: 'member_quota' }, 429)).mockResolvedValueOnce(reply({ error: 'quota' }, 429))
      .mockResolvedValueOnce(reply({ error: 'suspended' }, 403)).mockResolvedValueOnce(reply({ error: 'timeout' }, 504))
      .mockResolvedValueOnce(reply({ error: 'not_registered' }, 401));
    await expect(fetchLinkSpeeds('SS1')).rejects.toMatchObject({ kind: 'member_quota' });
    await expect(fetchLinkSpeeds('SS1')).rejects.toMatchObject({ kind: 'quota' });
    await expect(fetchLinkSpeeds('SS1')).rejects.toMatchObject({ kind: 'suspended' });
    await expect(fetchLinkSpeeds('SS1')).rejects.toMatchObject({ kind: 'timeout' });
    expect(await memberStatus()).toBe('member');
    await expect(fetchLinkSpeeds('SS1')).rejects.toMatchObject({ kind: 'not_registered' });
    expect(await memberStatus()).toBe('not_member');
  });

  it('skips the network without a relay or a membership', async () => {
    stored = null;
    await expect(fetchLinkSpeeds('SS1')).rejects.toMatchObject({ kind: 'not_registered' });
    process.env.EXPO_PUBLIC_ITS_RELAY_URL = 'http://traffic.example.test';
    await expect(fetchLinkSpeeds('SS1')).rejects.toMatchObject({ kind: 'not_configured' });
    expect(network).not.toHaveBeenCalled();
  });
});
