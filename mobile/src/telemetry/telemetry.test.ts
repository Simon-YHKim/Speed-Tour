import type { TelemetryProvider } from './index';

jest.mock('./flags', () => ({ monetization: { analytics: false, clarity: false } }));
jest.mock('expo-sqlite/kv-store', () => ({ Storage: { getItemAsync: jest.fn(), setItemAsync: jest.fn() } }));

const event = { name: 'drive_journal_started', params: {} } as const;
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

function setup(allowed: boolean) {
  jest.resetModules();
  const { Storage } = jest.requireMock<typeof import('expo-sqlite/kv-store')>('expo-sqlite/kv-store');
  jest.mocked(Storage.getItemAsync).mockResolvedValue(JSON.stringify({ analytics: allowed, ads: false }));
  jest.mocked(Storage.setItemAsync).mockResolvedValue(undefined);
  const { monetization } = jest.requireMock<typeof import('./flags')>('./flags');
  const { telemetryProviders } = jest.requireActual<typeof import('./providers')>('./providers');
  const { track, trackScreen } = jest.requireActual<typeof import('./index')>('./index');
  const { writeConsent } = jest.requireActual<typeof import('./consent')>('./consent');
  const provider = {
    name: 'analytics', start: jest.fn(async () => {}), track: jest.fn(), screen: jest.fn(),
    setCollectionEnabled: jest.fn<Promise<void>, [boolean]>(async () => {}),
  } satisfies TelemetryProvider;
  return { Storage, monetization, telemetryProviders, provider, track, trackScreen, writeConsent };
}

it.each([
  { reason: 'flag', flag: false, consent: true, registered: true },
  { reason: 'provider', flag: true, consent: true, registered: false },
  { reason: 'consent', flag: true, consent: false, registered: true },
])('drops telemetry without $reason', async ({ flag, consent, registered }) => {
  const { Storage, monetization, telemetryProviders, provider, track, trackScreen } = setup(consent);
  monetization.analytics = flag;
  monetization.clarity = !flag;
  if (registered) telemetryProviders.push(provider);

  track(event);
  trackScreen('/records');
  await flush();

  expect(provider.start).not.toHaveBeenCalled();
  expect(provider.setCollectionEnabled).not.toHaveBeenCalled();
  expect(provider.track).not.toHaveBeenCalled();
  expect(provider.screen).not.toHaveBeenCalled();
  if (!flag || !registered) expect(Storage.getItemAsync).not.toHaveBeenCalled();
});

it('delivers only catalog fields and screen names after enabling collection', async () => {
  const { monetization, telemetryProviders, provider, track, trackScreen } = setup(true);
  monetization.analytics = true;
  telemetryProviders.push(provider);
  const extra = { name: 'drive_journal_saved', params: { outcome: 'partial', note: 'private' } } as const;
  track(extra);
  trackScreen('/journal/private-session-id');
  trackScreen('/unrecognized-path');
  await flush();

  expect(provider.start).toHaveBeenCalledTimes(1);
  expect(provider.setCollectionEnabled).toHaveBeenCalledWith(true);
  expect(provider.track).toHaveBeenCalledWith({ name: 'drive_journal_saved', params: { outcome: 'partial' } });
  expect(provider.screen.mock.calls).toEqual([['journal']]);
});

it('disables a started provider on consent withdrawal and can resume without restarting', async () => {
  const { monetization, telemetryProviders, provider, track, writeConsent } = setup(false);
  monetization.analytics = true;
  telemetryProviders.push(provider);

  await writeConsent({ analytics: true });
  await flush();
  await writeConsent({ analytics: false });
  track(event);
  await flush();
  expect(provider.track).not.toHaveBeenCalled();
  expect(provider.setCollectionEnabled.mock.calls).toEqual([[true], [false]]);

  await writeConsent({ analytics: true });
  track(event);
  await flush();
  expect(provider.start).toHaveBeenCalledTimes(1);
  expect(provider.setCollectionEnabled.mock.calls).toEqual([[true], [false], [true]]);
  expect(provider.track).toHaveBeenCalledWith(event);
});

it('drops storage failures and synchronous or asynchronous provider failures', async () => {
  const { Storage, monetization, telemetryProviders, provider, track, trackScreen } = setup(true);
  monetization.analytics = true;
  telemetryProviders.push(provider);
  jest.mocked(Storage.getItemAsync).mockRejectedValueOnce(new Error('storage'));
  expect(() => track(event)).not.toThrow();
  await flush();
  expect(provider.start).not.toHaveBeenCalled();

  provider.start.mockRejectedValueOnce(new Error('start'));
  provider.setCollectionEnabled.mockRejectedValueOnce(new Error('collection'));
  provider.track.mockImplementationOnce(() => { throw new Error('track'); });
  provider.screen.mockRejectedValueOnce(new Error('screen'));
  expect(() => { track(event); track(event); trackScreen('/records'); track(event); }).not.toThrow();
  await flush();
  expect(provider.screen).toHaveBeenCalledWith('records');
  expect(provider.track).toHaveBeenCalledWith(event);
});
