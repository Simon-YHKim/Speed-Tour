import { getRandomBytesAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import type { LinkSpeed } from '@/domain/road/traffic';

const storageKey = 'road.trafficDevice.v1';
const credentialFormat = /^[a-f0-9]{64}$/;
const pairingFormat = /^[a-f0-9]{32}$/;
const storageOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

type Device = { endpoint: string; credential: string; registered: boolean };
export type TrafficErrorKind = 'not_configured' | 'not_registered' | 'pairing_rejected' | 'offline' |
  'timeout' | 'quota' | 'upstream' | 'bad_response';

export class TrafficError extends Error {
  constructor(readonly kind: TrafficErrorKind) {
    super(`traffic ${kind}`);
  }
}

function relayAddress() {
  const address = process.env.EXPO_PUBLIC_ITS_RELAY_URL?.trim().replace(/\/+$/, '') ?? '';
  if (/^https:\/\/[a-z0-9.-]+(?::\d{1,5})?$/i.test(address)) return address;
  if (__DEV__ && /^http:\/\/(?:127\.0\.0\.1|localhost|10\.0\.2\.2):\d{1,5}$/.test(address)) return address;
  return null;
}

async function readDevice(endpoint: string): Promise<Device | null> {
  try {
    const raw = await SecureStore.getItemAsync(storageKey, storageOptions);
    const device = raw ? JSON.parse(raw) : null;
    return device?.endpoint === endpoint && typeof device.registered === 'boolean' &&
      typeof device.credential === 'string' && credentialFormat.test(device.credential) ? device : null;
  } catch {
    // A restored Android backup cannot decrypt the old device credential.
    return null;
  }
}

async function saveDevice(device: Device) {
  await SecureStore.setItemAsync(storageKey, JSON.stringify(device), storageOptions);
}

export async function trafficDeviceStatus() {
  const endpoint = relayAddress();
  if (!endpoint) return 'not_configured';
  return (await readDevice(endpoint))?.registered ? 'registered' : 'not_registered';
}

async function request(endpoint: string, path: string, init: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(endpoint + path, { ...init, signal: controller.signal, redirect: 'error' });
    const payload = await response.json().catch(() => null);
    if (controller.signal.aborted) throw new TrafficError('timeout');
    return { status: response.status, ok: response.ok, payload };
  } catch (error) {
    if (error instanceof TrafficError) throw error;
    throw new TrafficError(controller.signal.aborted ? 'timeout' : 'offline');
  } finally {
    clearTimeout(timer);
  }
}

let registrationInFlight: Promise<void> | null = null;

export function registerTrafficDevice(value: string) {
  if (registrationInFlight) return registrationInFlight;
  registrationInFlight = pair(value).finally(() => { registrationInFlight = null; });
  return registrationInFlight;
}

async function pair(value: string) {
  const endpoint = relayAddress();
  if (!endpoint) throw new TrafficError('not_configured');
  const code = value.trim().toLowerCase();
  if (!pairingFormat.test(code)) throw new TrafficError('pairing_rejected');
  const existing = await readDevice(endpoint);
  if (existing?.registered) return;
  const credential = existing?.credential ?? Array.from(await getRandomBytesAsync(32), byte =>
    byte.toString(16).padStart(2, '0')).join('');
  // Save before sending so a lost response can be retried by the same installation.
  const device = { endpoint, credential, registered: false };
  await saveDevice(device);
  const response = await request(endpoint, '/v1/device/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, deviceToken: credential }),
  });
  if ([400, 401, 409].includes(response.status)) throw new TrafficError('pairing_rejected');
  if (!response.ok) throw new TrafficError('upstream');
  if (response.payload?.registered !== true) throw new TrafficError('bad_response');
  await saveDevice({ ...device, registered: true });
}

export async function fetchLinkSpeeds(courseId: string): Promise<LinkSpeed[]> {
  const endpoint = relayAddress();
  if (!endpoint) throw new TrafficError('not_configured');
  const device = await readDevice(endpoint);
  if (!device?.registered) throw new TrafficError('not_registered');
  const { ok, status, payload } = await request(endpoint, '/v1/traffic/' + encodeURIComponent(courseId), {
    headers: { Authorization: 'Bearer ' + device.credential },
  });
  if (status === 401) {
    if ((await readDevice(endpoint))?.credential === device.credential) {
      await SecureStore.deleteItemAsync(storageKey, storageOptions).catch(() => undefined);
    }
    throw new TrafficError('not_registered');
  }
  if (status === 429) throw new TrafficError('quota');
  if (status === 504) throw new TrafficError('timeout');
  if (!ok) throw new TrafficError(payload?.error === 'bad_response' ? 'bad_response' : 'upstream');
  if (!Array.isArray(payload?.readings) || !payload.readings.every(isLinkSpeed)) throw new TrafficError('bad_response');
  return payload.readings;
}

function isLinkSpeed(value: unknown): value is LinkSpeed {
  if (value === null || typeof value !== 'object') return false;
  const { linkId, speedKmh, createdAt } = value as Partial<LinkSpeed>;
  return typeof linkId === 'string' && /^\d{10}$/.test(linkId) && typeof speedKmh === 'number' &&
    Number.isFinite(speedKmh) && speedKmh >= 0 && (createdAt === null || typeof createdAt === 'string');
}
