import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';

import { boardCities, boardPost, boardPosts, createPost, deletePost, readPost, reportPost } from './board';

jest.mock('expo-crypto', () => ({ getRandomBytesAsync: jest.fn() }));
jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only', getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn(),
}));

const address = 'https://relay.example.test';
const credential = '13'.repeat(32);
const endpointEnvBefore = process.env.EXPO_PUBLIC_ITS_RELAY_URL;
const wire = {
  id: 'p1', city: '강원 인제군', title: '한계령 옛길', note: '', points: [[38.1, 128.4], [38.11, 128.41]], distanceM: 1400,
  nickname: '레인', authorKey: 'a1', mine: false, createdAt: 1_765_000_000_000,
};
let stored: string | null;
let network: jest.SpiedFunction<typeof fetch>;

beforeEach(() => {
  jest.clearAllMocks();
  process.env.EXPO_PUBLIC_ITS_RELAY_URL = address;
  stored = JSON.stringify({ endpoint: address, credential, registered: true });
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async () => stored);
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async () => { stored = null; });
  network = jest.spyOn(globalThis, 'fetch');
});
afterEach(() => {
  jest.restoreAllMocks();
  if (endpointEnvBefore === undefined) delete process.env.EXPO_PUBLIC_ITS_RELAY_URL;
  else process.env.EXPO_PUBLIC_ITS_RELAY_URL = endpointEnvBefore;
});
function reply(payload: unknown, status = 200, path = '/v1/board/posts') {
  return { ok: status < 300, status, url: address + path, json: async () => payload } as Response;
}

describe('board client', () => {
  it('reads a city page with the member token and turns point pairs into coordinates', async () => {
    network.mockResolvedValueOnce(reply({ posts: [wire], next: 'c2' }));
    const page = await boardPosts('강원 인제군', 'c1');
    expect(page.next).toBe('c2');
    expect(page.posts[0].points).toEqual([{ lat: 38.1, lon: 128.4 }, { lat: 38.11, lon: 128.41 }]);
    const [url, init] = network.mock.calls[0];
    expect(url).toBe(`${address}/v1/board/posts?city=${encodeURIComponent('강원 인제군')}&before=c1`);
    expect(init?.method).toBe('GET');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer ' + credential);
  });

  it('sends a draft as [lat, lng] pairs and reads back the stored post', async () => {
    network.mockResolvedValueOnce(reply({ post: { ...wire, mine: true } }, 201));
    const post = await createPost({ city: wire.city, title: wire.title, note: '', points: [{ lat: 38.1, lon: 128.4 }, { lat: 38.11, lon: 128.41 }] });
    expect(post.mine).toBe(true);
    expect(JSON.parse(String(network.mock.calls[0][1]?.body))).toEqual({
      city: wire.city, title: wire.title, note: '', points: [[38.1, 128.4], [38.11, 128.41]],
    });
  });

  it('lists city counts, one post, deletes and reports', async () => {
    network.mockResolvedValueOnce(reply({ cities: [{ city: wire.city, count: 3 }] }, 200, '/v1/board/cities'))
      .mockResolvedValueOnce(reply({ post: wire }, 200, '/v1/board/posts/p1'))
      .mockResolvedValueOnce(reply({ ok: true }, 200, '/v1/board/posts/p1'))
      .mockResolvedValueOnce(reply({ ok: true }, 200, '/v1/board/posts/p1/report'));
    await expect(boardCities()).resolves.toEqual([{ city: wire.city, count: 3 }]);
    await expect(boardPost('p1')).resolves.toMatchObject({ id: 'p1' });
    await deletePost('p1');
    await reportPost('p1', 'danger');
    expect(network.mock.calls[2][1]?.method).toBe('DELETE');
    expect(JSON.parse(String(network.mock.calls[3][1]?.body))).toEqual({ reason: 'danger' });
  });

  it('maps refusals to kinds, and forgets a token the relay no longer knows', async () => {
    for (const [status, kind] of [[403, 'suspended'], [429, 'quota'], [400, 'invalid'], [404, 'not_found'], [500, 'upstream']] as const) {
      network.mockResolvedValueOnce(reply({ error: 'x' }, status));
      await expect(boardPosts('서울특별시')).rejects.toMatchObject({ kind });
    }
    expect(stored).not.toBeNull();
    network.mockResolvedValueOnce(reply({ error: 'not_registered' }, 401));
    await expect(boardPosts('서울특별시')).rejects.toMatchObject({ kind: 'not_member' });
    expect(stored).toBeNull();
    await expect(boardPosts('서울특별시')).rejects.toMatchObject({ kind: 'not_member' });
    expect(network).toHaveBeenCalledTimes(6);
  });

  it('refuses a malformed answer instead of drawing it', async () => {
    expect(() => readPost({ ...wire, points: [[38.1, 128.4]] })).toThrow('board bad_response');
    expect(() => readPost({ ...wire, points: [[38.1, '128']] })).toThrow('board bad_response');
    expect(() => readPost({ ...wire, mine: 'yes' })).toThrow('board bad_response');
    network.mockResolvedValueOnce(reply({ posts: 'none' }));
    await expect(boardPosts('서울특별시')).rejects.toMatchObject({ kind: 'bad_response' });
  });

  it('says when the build has no relay', async () => {
    delete process.env.EXPO_PUBLIC_ITS_RELAY_URL;
    await expect(boardCities()).rejects.toMatchObject({ kind: 'not_configured' });
    expect(network).not.toHaveBeenCalled();
  });
});
