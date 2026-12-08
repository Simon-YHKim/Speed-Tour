const key = 'nearby.quietHours';

export const quietHoursOptions = [
  { value: 'off', label: '끔' },
  { value: '22-07', label: '22:00–07:00' },
  { value: '23-06', label: '23:00–06:00' },
] as const;
export type QuietHours = (typeof quietHoursOptions)[number]['value'];

function getStore() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- Keep the native store lazy for headless startup.
  return (require('expo-sqlite/kv-store') as typeof import('expo-sqlite/kv-store')).Storage;
}

export async function readQuietHours(): Promise<QuietHours> {
  const stored = await getStore().getItemAsync(key);
  return quietHoursOptions.find(option => option.value === stored)?.value ?? 'off';
}

export async function writeQuietHours(value: QuietHours) {
  await getStore().setItemAsync(key, value);
}

export function isQuietHour(setting: QuietHours, localTime: Date) {
  const hour = localTime.getHours();
  switch (setting) {
    case '22-07': return hour >= 22 || hour < 7;
    case '23-06': return hour >= 23 || hour < 6;
    case 'off': return false;
  }
}
