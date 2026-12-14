import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';

import { defaultAvatarSpec } from '@/avatar';
import PortraitScreen from '@/app/portrait';
import { pickPortraitPhoto } from './portrait';

const mockKv = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({ Storage: {
  getItemAsync: async (key: string) => mockKv.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => { mockKv.set(key, value); },
  removeItemAsync: async (key: string) => { mockKv.delete(key); },
} }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), navigate: jest.fn(), canGoBack: () => true } }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('./portrait', () => ({ ...jest.requireActual('./portrait'), pickPortraitPhoto: jest.fn() }));
// The studio has its own tests; here it only hands back a spec.
jest.mock('@/avatar/AvatarStudio', () => ({
  AvatarStudio: ({ onSave }: { onSave: (spec: unknown) => void }) => {
    const { Pressable, Text } = jest.requireActual<typeof import('react-native')>('react-native');
    const { defaultAvatarSpec: spec } = jest.requireActual<typeof import('@/avatar')>('@/avatar');
    return <Pressable accessibilityLabel="스튜디오 저장" onPress={() => onSave({ ...spec(), seed: 'studio' })}><Text>save</Text></Pressable>;
  },
}));

let root: Root;
beforeEach(() => {
  root = createRoot();
  mockKv.clear();
});
afterEach(async () => {
  await act(async () => root.unmount());
});
const all = (label: string) => root.container.queryAll(n => n.props.accessibilityLabel === label);
const tap = async (label: string) => act(async () => all(label).find(n => n.props.onClick)!.props.onClick());
const stored = () => JSON.parse(mockKv.get('profile.portrait.v1') ?? 'null');

it('picks a photo, swaps it for an avatar and clears it, on this device only', async () => {
  await act(async () => root.render(<PortraitScreen />));
  expect(all('지금 초상화, 없음')).not.toHaveLength(0);
  expect(all('초상화 지우기')).toHaveLength(0);

  jest.mocked(pickPortraitPhoto).mockResolvedValueOnce({ kind: 'photo', jpegBase64: 'QUJD' });
  await tap('사진 고르기');
  expect(stored()).toEqual({ kind: 'photo', jpegBase64: 'QUJD' });
  expect(all('지금 초상화, 사진')).not.toHaveLength(0);

  await tap('아바타 만들기');
  await tap('스튜디오 저장');
  expect(stored()).toEqual({ kind: 'avatar', spec: { ...defaultAvatarSpec(), seed: 'studio' } });
  expect(all('지금 초상화, 아바타')).not.toHaveLength(0);
  expect(all('아바타 고치기')).not.toHaveLength(0);

  await tap('초상화 지우기');
  expect(stored()).toBeNull();
  expect(all('지금 초상화, 없음')).not.toHaveLength(0);
});

it('keeps the current portrait when the picker is cancelled', async () => {
  mockKv.set('profile.portrait.v1', JSON.stringify({ kind: 'photo', jpegBase64: 'WFla' }));
  await act(async () => root.render(<PortraitScreen />));
  jest.mocked(pickPortraitPhoto).mockResolvedValueOnce(null);
  await tap('사진 고르기');
  expect(stored()).toEqual({ kind: 'photo', jpegBase64: 'WFla' });
});
