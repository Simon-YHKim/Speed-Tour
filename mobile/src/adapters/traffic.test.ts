import * as SecureStore from 'expo-secure-store';

import {
  clearTrafficCache, courseBox, fetchLinkSpeeds, parseLinkSpeeds, readTrafficKey, TrafficError, writeTrafficKey,
} from './traffic';

const mockKeys = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => mockKeys.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => { mockKeys.set(key, value); }),
  deleteItemAsync: jest.fn(async (key: string) => { mockKeys.delete(key); }),
}));

const route = [{ lat: 38.2, lon: 128.4 }, { lat: 38.25, lon: 128.5 }];
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;
const fetchMock = jest.fn();

beforeEach(() => {
  mockKeys.clear();
  clearTrafficCache();
  fetchMock.mockReset();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});

describe('ITS traffic adapter', () => {
  it('asks for the course box only, with the stored key, and never without one', async () => {
    await expect(fetchLinkSpeeds(route)).rejects.toMatchObject({ kind: 'no_key' });
    expect(fetchMock).not.toHaveBeenCalled();
    await writeTrafficKey('  my-key  ');
    expect(await readTrafficKey()).toBe('my-key');
    fetchMock.mockResolvedValue(ok({ body: { items: [{ linkId: '2650035200', speed: '54', createdDate: '20261208103000' }] } }));
    expect(await fetchLinkSpeeds(route)).toEqual([{ linkId: '2650035200', speedKmh: 54, createdAt: '20261208103000' }]);
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe('https://openapi.its.go.kr:9443/trafficInfo');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      apiKey: 'my-key', type: 'all', getType: 'json', minX: '128.398', maxX: '128.502', minY: '38.198', maxY: '38.252',
    });
  });

  it('reuses a reading for five minutes to spare the monthly quota', async () => {
    await writeTrafficKey('k');
    fetchMock.mockResolvedValue(ok({ items: [{ linkId: 'a', speed: 40 }] }));
    await fetchLinkSpeeds(route, 0);
    await fetchLinkSpeeds(route, 4 * 60_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await fetchLinkSpeeds(route, 6 * 60_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('explains network, HTTP and API failures without the key in the message', async () => {
    await writeTrafficKey('secret-key');
    fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
    const offline = await fetchLinkSpeeds(route).catch(e => e);
    expect(offline).toBeInstanceOf(TrafficError);
    expect(offline.kind).toBe('offline');
    expect(offline.message).not.toContain('secret-key');
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) } as Response);
    await expect(fetchLinkSpeeds(route)).rejects.toMatchObject({ kind: 'rejected', code: '500' });
  });

  it('finds the link list wherever the JSON wraps it and reads API error codes', () => {
    expect(parseLinkSpeeds({ response: { body: { items: { item: [{ linkId: 'x', speed: '33.5' }] } } } }))
      .toEqual([{ linkId: 'x', speedKmh: 33.5, createdAt: null }]);
    expect(() => parseLinkSpeeds({ header: { resultCode: '4001', resultMsg: '월간 API 호출 한도를 초과하였습니다' } }))
      .toThrow(expect.objectContaining({ kind: 'quota' }));
    expect(() => parseLinkSpeeds({ resultCode: '4005', resultMsg: '승인되지 않은 URL 입니다' }))
      .toThrow(expect.objectContaining({ kind: 'rejected', code: '4005' }));
    expect(parseLinkSpeeds({ resultCode: '0', items: [] })).toEqual([]);
  });

  it('drops blank speeds instead of reading them as a standstill', () => {
    expect(parseLinkSpeeds({ resultCode: 0, items: [
      { linkId: 'n', speed: null }, { linkId: 'e', speed: '' }, { linkId: 's', speed: ' ' }, { linkId: 'b', speed: false },
      { linkId: 'neg', speed: -1 }, { linkId: 'z', speed: 0 }, { linkId: 'ok', speed: '41' },
    ] })).toEqual([{ linkId: 'z', speedKmh: 0, createdAt: null }, { linkId: 'ok', speedKmh: 41, createdAt: null }]);
  });

  it('does not call an unknown payload "no traffic"', () => {
    expect(() => parseLinkSpeeds({ error: 'gateway' })).toThrow(expect.objectContaining({ kind: 'bad_response' }));
  });

  it('tells a timeout from a network failure', async () => {
    jest.useFakeTimers();
    try {
      await writeTrafficKey('k');
      fetchMock.mockImplementation((_url, options) => new Promise((_, reject) => {
        options?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      }));
      const result = fetchLinkSpeeds(route).catch(e => e);
      await jest.advanceTimersByTimeAsync(10_000);
      expect(await result).toMatchObject({ kind: 'timeout' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('joins a request already out instead of spending another call', async () => {
    await writeTrafficKey('k');
    let answer: (value: Response) => void = () => undefined;
    fetchMock.mockReturnValueOnce(new Promise<Response>(resolve => { answer = resolve; }));
    const first = fetchLinkSpeeds(route);
    const second = fetchLinkSpeeds(route);
    await new Promise<void>(resolve => setImmediate(resolve));
    answer(ok({ resultCode: 0, items: [{ linkId: 'a', speed: 30 }] }));
    expect(await first).toEqual(await second);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('pads the course box a little', () => {
    expect(courseBox(route)).toEqual({ minX: 128.398, maxX: 128.502, minY: 38.198, maxY: 38.252 });
  });

  it('reads a key restored from another phone as no key', async () => {
    jest.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error('Could not decrypt'));
    expect(await readTrafficKey()).toBeNull();
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('road.itsKey');
  });

  it('forgets the key when it is cleared', async () => {
    await writeTrafficKey('k');
    await writeTrafficKey('   ');
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('road.itsKey');
    expect(await readTrafficKey()).toBeNull();
  });
});
