import { getConsent, readConsent, subscribeConsent } from './consent';
import { catalogEvent, screenForPath, type TelemetryEvent } from './events';
import { monetization } from './flags';
import { telemetryProviders } from './providers';

export interface TelemetryProvider {
  name: 'analytics' | 'clarity';
  start(): Promise<void>;
  track(event: TelemetryEvent): void;
  screen(name: string): void;
  setCollectionEnabled(on: boolean): Promise<void>;
}

type Delivery = (provider: TelemetryProvider) => void;
type ProviderState = { started: boolean; enabled?: boolean; pending: Promise<void> };
const states = new Map<TelemetryProvider, ProviderState>();

function schedule(provider: TelemetryProvider, deliver?: Delivery) {
  let state = states.get(provider);
  if (!state) {
    state = { started: false, pending: Promise.resolve() };
    states.set(provider, state);
  }
  const entry = state;
  // Serialize SDK lifecycle changes, with a fresh consent check after each async boundary.
  entry.pending = entry.pending.then(async () => {
    if (getConsent()?.analytics && !entry.started) {
      await provider.start();
      entry.started = true;
    }
    const on = getConsent()?.analytics === true;
    if (entry.started && entry.enabled !== on) {
      entry.enabled = undefined;
      await provider.setCollectionEnabled(on);
      entry.enabled = on;
    }
    if (entry.enabled && getConsent()?.analytics) void Promise.resolve(deliver?.(provider)).catch(() => {});
  }).catch(() => {});
}

subscribeConsent(() => {
  for (const provider of telemetryProviders) {
    if (monetization[provider.name] && (getConsent()?.analytics || states.has(provider))) schedule(provider);
  }
});

function dispatch(deliver: Delivery) {
  const providers = telemetryProviders.filter(provider => monetization[provider.name]);
  if (!providers.length) return;
  const consent = getConsent();
  if (consent) {
    if (consent.analytics) for (const provider of providers) schedule(provider, deliver);
    return;
  }
  void readConsent().then(saved => {
    if (saved.analytics) for (const provider of providers) schedule(provider, deliver);
  }).catch(() => {});
}

export function track(event: TelemetryEvent): void {
  try {
    const safe = catalogEvent(event);
    dispatch(provider => safe.name === 'screen_view' ? provider.screen(safe.params.screen) : provider.track(safe));
  } catch { /* Telemetry must not interrupt the app. */ }
}

export function trackScreen(pathname: string): void {
  try {
    const screen = screenForPath(pathname);
    if (screen) track({ name: 'screen_view', params: { screen } });
  } catch { /* Telemetry must not interrupt navigation. */ }
}
