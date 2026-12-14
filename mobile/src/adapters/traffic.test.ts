import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { getRandomBytesAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import { fetchLinkSpeeds, registerTrafficDevice, trafficDeviceStatus } from './traffic';

jest.mock('expo-crypto', () => ({ getRandomBytesAsync: jest.fn() }));
jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only', getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn(),
}));

const address = 'https://traffic.example.test';
const credential = '13'.repeat(32);
const code = 'ab'.repeat(16);
const endpointEnvBefore = process.env.EXPO_PUBLIC_ITS_RELAY_URL;
const mockGet = jest.mocked(SecureStore.getItemAsync);
const mockWrite = jest.mocked(SecureStore.setItemAsync);
const mockDelete = jest.mocked(SecureStore.deleteItemAsync);
let stored: string | null;
let network: jest.SpiedFunction<typeof fetch>;

beforeEach(() => {
  jest.clearAllMocks();
  process.env.EXPO_PUBLIC_ITS_RELAY_URL = address;
  stored = null;
  mockGet.mockImplementation(async () => stored);
  mockWrite.mockImplementation(async (_key, value) => { stored = value; });
  mockDelete.mockImplementation(async () => { stored = null; });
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

describe('device-only ITS traffic', () => {
  it('pairs once without storing the code and sends only the course ID and device authorization', async () => {
    network.mockResolvedValueOnce(reply({ registered: true }))
      .mockResolvedValueOnce(reply({ readings: [{ linkId: '2650024100', speedKmh: 42, createdAt: null }] }));
    await registerTrafficDevice(code);
    expect(await trafficDeviceStatus()).toBe('registered');
    expect(stored).not.toContain(code);
    expect(mockWrite).toHaveBeenCalledWith('road.trafficDevice.v1', expect.any(String), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    await expect(fetchLinkSpeeds('SS1')).resolves.toHaveLength(1);
    expect(network).toHaveBeenLastCalledWith(address + '/v1/traffic/SS1', expect.objectContaining({
      headers: { Authorization: 'Bearer ' + credential },
    }));
    expect(network.mock.calls[1][1]?.body).toBeUndefined();
  });

  it('reuses the pending device credential if the registration response was lost', async () => {
    network.mockRejectedValueOnce(new Error('connection reset')).mockResolvedValueOnce(reply({ registered: true }));
    await expect(registerTrafficDevice(code)).rejects.toMatchObject({ kind: 'offline' });
    expect(await trafficDeviceStatus()).toBe('not_registered');
    await registerTrafficDevice(code);
    expect(getRandomBytesAsync).toHaveBeenCalledTimes(1);
    expect(network.mock.calls[1][1]?.body).toBe(network.mock.calls[0][1]?.body);
  });

  it('joins simultaneous registration taps before a device credential is created', async () => {
    network.mockResolvedValueOnce(reply({ registered: true }));
    const first = registerTrafficDevice(code);
    const second = registerTrafficDevice(code);
    expect(first).toBe(second);
    await Promise.all([first, second]);
    expect(getRandomBytesAsync).toHaveBeenCalledTimes(1);
    expect(network).toHaveBeenCalledTimes(1);
  });

  it('asks for re-registration after a revocation and keeps quota errors distinct', async () => {
    network.mockResolvedValueOnce(reply({ registered: true })).mockResolvedValueOnce(reply({}, 429))
      .mockResolvedValueOnce(reply({}, 401));
    await registerTrafficDevice(code);
    await expect(fetchLinkSpeeds('SS1')).rejects.toMatchObject({ kind: 'quota' });
    expect(await trafficDeviceStatus()).toBe('registered');
    await expect(fetchLinkSpeeds('SS1')).rejects.toMatchObject({ kind: 'not_registered' });
    expect(await trafficDeviceStatus()).toBe('not_registered');
  });

  it('skips network calls when the relay was never configured or the device has no registration', async () => {
    await expect(fetchLinkSpeeds('SS1')).rejects.toMatchObject({ kind: 'not_registered' });
    process.env.EXPO_PUBLIC_ITS_RELAY_URL = 'http://traffic.example.test';
    await expect(registerTrafficDevice(code)).rejects.toMatchObject({ kind: 'not_configured' });
    expect(network).not.toHaveBeenCalled();
  });
});
