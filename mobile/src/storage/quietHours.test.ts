import { Storage } from 'expo-sqlite/kv-store';
import { isQuietHour, readQuietHours, writeQuietHours, type QuietHours } from './quietHours';

jest.mock('expo-sqlite/kv-store', () => ({ Storage: { getItemAsync: jest.fn(), setItemAsync: jest.fn() } }));

test.each<[QuietHours, number, number, boolean]>([
  ['off', 23, 30, false],
  ['22-07', 21, 59, false], ['22-07', 22, 0, true], ['22-07', 0, 0, true],
  ['22-07', 6, 59, true], ['22-07', 7, 0, false],
  ['23-06', 22, 59, false], ['23-06', 23, 0, true], ['23-06', 0, 0, true],
  ['23-06', 5, 59, true], ['23-06', 6, 0, false],
])('%s at local %i:%i is quiet: %s', (setting, hour, minute, expected) => {
  expect(isQuietHour(setting, new Date(2026, 11, 8, hour, minute))).toBe(expected);
});

test('defaults to off and persists only a supported choice in the key-value store', async () => {
  const read = jest.mocked(Storage.getItemAsync);
  read.mockResolvedValueOnce(null).mockResolvedValueOnce('unrecognized').mockResolvedValueOnce('23-06');
  await expect(readQuietHours()).resolves.toBe('off');
  await expect(readQuietHours()).resolves.toBe('off');
  await writeQuietHours('23-06');
  expect(Storage.setItemAsync).toHaveBeenCalledWith('nearby.quietHours', '23-06');
  await expect(readQuietHours()).resolves.toBe('23-06');
  expect(read).toHaveBeenLastCalledWith('nearby.quietHours');
});
