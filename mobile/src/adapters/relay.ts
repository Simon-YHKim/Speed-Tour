/** The Speed Tour relay (server/worker.mjs): its address from the build and one JSON request helper. */

export class RelayError extends Error {
  constructor(readonly kind: 'offline' | 'timeout') {
    super(`relay ${kind}`);
  }
}

/** The relay origin from EXPO_PUBLIC_ITS_RELAY_URL: HTTPS, or a loopback address in development builds. */
export function relayAddress() {
  const address = process.env.EXPO_PUBLIC_ITS_RELAY_URL?.trim().replace(/\/+$/, '') ?? '';
  if (/^https:\/\/[a-z0-9.-]+(?::\d{1,5})?$/i.test(address)) return address;
  if (__DEV__ && /^http:\/\/(?:127\.0\.0\.1|localhost|10\.0\.2\.2):\d{1,5}$/.test(address)) return address;
  return null;
}

export async function relayRequest(endpoint: string, path: string, init: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(endpoint + path, { ...init, signal: controller.signal, redirect: 'error' });
    // React Native's fetch on Android follows redirects whatever `redirect` says, so an answer that
    // came from anywhere but the relay is refused here.
    if (response.redirected || (response.url && !response.url.startsWith(endpoint + '/'))) throw new RelayError('offline');
    const payload = await response.json().catch(() => null);
    if (controller.signal.aborted) throw new RelayError('timeout');
    return { status: response.status, ok: response.ok, payload };
  } catch (error) {
    if (error instanceof RelayError) throw error;
    throw new RelayError(controller.signal.aborted ? 'timeout' : 'offline');
  } finally {
    clearTimeout(timer);
  }
}
