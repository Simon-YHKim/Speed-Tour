import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { centerSquare, parsePortrait, photoUri, pickPortraitPhoto, readPortrait, savePortrait } from './portrait';

const mockStore = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({
  Storage: {
    getItemAsync: async (key: string) => mockStore.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => { mockStore.set(key, value); },
    removeItemAsync: async (key: string) => { mockStore.delete(key); },
  },
}));
const mockLaunch = jest.fn<() => Promise<unknown>>();
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: () => mockLaunch() }));
const mockSteps: string[] = [];
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: (uri: string) => {
      mockSteps.push(`open ${uri}`);
      const context = {
        crop: (rect: object) => { mockSteps.push(`crop ${JSON.stringify(rect)}`); return context; },
        resize: (size: object) => { mockSteps.push(`resize ${JSON.stringify(size)}`); return context; },
        renderAsync: async () => ({
          saveAsync: async (options: object) => { mockSteps.push(`save ${JSON.stringify(options)}`); return { base64: 'QUJD' }; },
        }),
      };
      return context;
    },
  },
}));

beforeEach(() => {
  mockStore.clear();
  mockSteps.length = 0;
  mockLaunch.mockReset();
});

describe('portrait store', () => {
  it('keeps a photo or an avatar and reads anything else as no portrait', async () => {
    await savePortrait({ kind: 'photo', jpegBase64: 'QUJD' });
    await expect(readPortrait()).resolves.toEqual({ kind: 'photo', jpegBase64: 'QUJD' });
    await savePortrait({ kind: 'avatar', spec: { v: 64, seed: 'a' } });
    await expect(readPortrait()).resolves.toEqual({ kind: 'avatar', spec: { v: 64, seed: 'a' } });
    await savePortrait(null);
    await expect(readPortrait()).resolves.toBeNull();
    for (const raw of ['{', '{"kind":"photo","jpegBase64":"<svg>"}', '{"kind":"photo","jpegBase64":""}',
      JSON.stringify({ kind: 'photo', jpegBase64: 'A'.repeat(400_001) }), '{"kind":"avatar","spec":"x"}', '{"kind":"url"}']) {
      expect(parsePortrait(raw)).toBeNull();
    }
    expect(photoUri('QUJD')).toBe('data:image/jpeg;base64,QUJD');
  });

  it('crops the center square', () => {
    expect(centerSquare(4000, 3000)).toEqual({ originX: 500, originY: 0, width: 3000, height: 3000 });
    expect(centerSquare(1080, 1921)).toEqual({ originX: 0, originY: 420, width: 1080, height: 1080 });
  });
});

describe('pickPortraitPhoto', () => {
  it('returns null when the driver cancels', async () => {
    mockLaunch.mockResolvedValueOnce({ canceled: true, assets: null });
    await expect(pickPortraitPhoto()).resolves.toBeNull();
    expect(mockSteps).toEqual([]);
  });

  it('squares and shrinks a large photo to a 512 px JPEG', async () => {
    mockLaunch.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///a.heic', width: 4000, height: 3000 }] });
    await expect(pickPortraitPhoto()).resolves.toEqual({ kind: 'photo', jpegBase64: 'QUJD' });
    expect(mockSteps).toEqual([
      'open file:///a.heic',
      'crop {"originX":500,"originY":0,"width":3000,"height":3000}',
      'resize {"width":512,"height":512}',
      'save {"base64":true,"compress":0.8,"format":"jpeg"}',
    ]);
  });

  it('leaves a small square photo at its size', async () => {
    mockLaunch.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///b.jpg', width: 300, height: 300 }] });
    await pickPortraitPhoto();
    expect(mockSteps).toEqual(['open file:///b.jpg', 'save {"base64":true,"compress":0.8,"format":"jpeg"}']);
  });
});
