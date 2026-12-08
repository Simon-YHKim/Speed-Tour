const key = 'road.autoCheck';

function getStore() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- Match the lazy store used by nearby settings.
  return (require('expo-sqlite/kv-store') as typeof import('expo-sqlite/kv-store')).Storage;
}

export async function readRoadAutoCheck(): Promise<boolean> {
  return (await getStore().getItemAsync(key)) === 'true';
}

export async function writeRoadAutoCheck(enabled: boolean) {
  await getStore().setItemAsync(key, String(enabled));
}
