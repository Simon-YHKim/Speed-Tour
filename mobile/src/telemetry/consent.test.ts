jest.mock('expo-sqlite/kv-store', () => ({ Storage: { getItemAsync: jest.fn(), setItemAsync: jest.fn() } }));

it('defaults to opt-out and persists both switches across reloads', async () => {
  let saved: string | null = null;
  function openConsent() {
    jest.resetModules();
    const { Storage } = jest.requireMock<typeof import('expo-sqlite/kv-store')>('expo-sqlite/kv-store');
    jest.mocked(Storage.getItemAsync).mockImplementation(async () => saved);
    jest.mocked(Storage.setItemAsync).mockImplementation(async (_key, value) => { saved = String(value); });
    return jest.requireActual<typeof import('./consent')>('./consent');
  }
  const { readConsent, writeConsent, subscribeConsent } = openConsent();
  expect(await readConsent()).toEqual({ analytics: false, ads: false });

  const listener = jest.fn();
  const unsubscribe = subscribeConsent(listener);
  await Promise.all([writeConsent({ analytics: true }), writeConsent({ ads: true })]);
  expect(listener).toHaveBeenCalledTimes(2);
  unsubscribe();
  await writeConsent({ analytics: false });
  expect(listener).toHaveBeenCalledTimes(2);

  const reopened = openConsent();
  expect(await reopened.readConsent()).toEqual({ analytics: false, ads: true });
});

it.each(['{', '{"analytics":"true","ads":1}'])('fails closed for invalid saved consent %s', async (raw) => {
  jest.resetModules();
  const { Storage } = jest.requireMock<typeof import('expo-sqlite/kv-store')>('expo-sqlite/kv-store');
  jest.mocked(Storage.getItemAsync).mockResolvedValue(raw);
  const { readConsent } = jest.requireActual<typeof import('./consent')>('./consent');
  expect(await readConsent()).toEqual({ analytics: false, ads: false });
});
