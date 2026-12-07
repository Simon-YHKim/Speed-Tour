// Kit v3 has no onboarding field. This store uses its own database and user_version.
const key = 'onboarding.completed';

function getStore() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- Load inside the operation so a missing native module reaches the UI error path.
  return (require('expo-sqlite/kv-store') as typeof import('expo-sqlite/kv-store')).Storage;
}

export async function hasCompletedStart() {
  return (await getStore().getItemAsync(key)) === '1';
}

export async function completeStart() {
  await getStore().setItemAsync(key, '1');
}
