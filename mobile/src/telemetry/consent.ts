export type Consent = Readonly<{ analytics: boolean; ads: boolean }>;

const key = 'monetization.consent';
const defaults: Consent = { analytics: false, ads: false };
const listeners = new Set<() => void>();
let current: Consent | null = null;
let loading: Promise<Consent> | undefined;
let pendingWrite = Promise.resolve();

function getStore() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- Keep native storage lazy, as in firstRun.ts.
  return (require('expo-sqlite/kv-store') as typeof import('expo-sqlite/kv-store')).Storage;
}

function publish(consent: Consent) {
  current = consent;
  for (const listener of listeners) listener();
  return consent;
}

export function getConsent() {
  return current;
}

export async function readConsent(): Promise<Consent> {
  if (current) return current;
  loading ??= (async () => {
    const raw = await getStore().getItemAsync(key);
    if (!raw) return publish(defaults);
    let saved: Partial<Consent> | null = null;
    try { saved = JSON.parse(raw); } catch { /* A malformed value grants no consent. */ }
    return publish({ analytics: saved?.analytics === true, ads: saved?.ads === true });
  })().finally(() => { loading = undefined; });
  return loading;
}

export function writeConsent(changes: Partial<Consent>): Promise<void> {
  const write = pendingWrite.then(async () => {
    const previous = await readConsent();
    const next = { analytics: changes.analytics ?? previous.analytics, ads: changes.ads ?? previous.ads };
    await getStore().setItemAsync(key, JSON.stringify(next));
    publish(next);
  });
  pendingWrite = write.catch(() => {});
  return write;
}

export function subscribeConsent(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
