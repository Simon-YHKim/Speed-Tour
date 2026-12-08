import { Storage } from 'expo-sqlite/kv-store';
import { AppState } from 'react-native';

import { fetchCourseWeather, WeatherError } from './weather';

jest.mock('expo-constants', () => ({ expoConfig: { version: '0.1.3' } }));
jest.mock('expo-sqlite/kv-store', () => ({ Storage: { getItemAsync: jest.fn(), setItemAsync: jest.fn() } }));

const now = '2026-12-08T01:37:00Z';
const updatedAt = '2026-12-08T00:15:00Z';
const lastModified = 'Tue, 08 Dec 2026 00:15:00 GMT';
const expires = 'Tue, 08 Dec 2026 02:00:00 GMT';
const point = { lat: 37.12349, lon: -127.98769 };
const period = { details: { precipitation_amount: 0.2 }, summary: { symbol_code: 'rain' } };
const hourly = (time: string, air_temperature: number) => ({
  time,
  data: { instant: { details: { air_temperature } }, next_1_hours: period },
});
const sample = hourly('2026-12-08T01:00:00Z', 4);
const payload = (timeseries = [sample]) => ({ properties: { meta: { updated_at: updatedAt }, timeseries } });
const forecast = {
  forecastAt: sample.time, updatedAt, airTemperatureC: 4, precipitationMm: 0.2, precipitationHours: 1, symbol: 'rain',
};

const values = new Map<string, string>();
const initialAppState = AppState.currentState;
let request: jest.SpiedFunction<typeof fetch>;

function response(body: unknown, status = 200, headers: Record<string, string> = { Expires: expires, 'Last-Modified': lastModified }) {
  return {
    status, ok: status >= 200 && status < 300,
    headers: { get: (name: string) => headers[name] ?? null },
    json: jest.fn(async () => body),
  } as unknown as Response;
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(now) });
  jest.clearAllMocks();
  values.clear();
  AppState.currentState = 'active';
  jest.mocked(Storage.getItemAsync).mockImplementation(async key => values.get(key) ?? null);
  jest.mocked(Storage.setItemAsync).mockImplementation(async (key, value) => {
    if (typeof value === 'string') values.set(key, value);
  });
  request = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected weather request'));
});

afterEach(() => {
  AppState.currentState = initialAppState;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('truncates positive and negative coordinates and sends the identifying User-Agent', async () => {
  request.mockResolvedValue(response(payload()));
  await expect(fetchCourseWeather(point)).resolves.toEqual(forecast);
  expect(request).toHaveBeenCalledWith(
    'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=37.1234&lon=-127.9876',
    { headers: { 'User-Agent': 'RallyRoadbook/0.1.3 github.com/Simon-YHKim/Speed-Tour' }, signal: expect.any(AbortSignal) },
  );
  expect(Storage.setItemAsync).toHaveBeenCalledWith('road.weather.lat=37.1234&lon=-127.9876', expect.any(String));
});

test('keeps coordinates already at four decimals and normalizes values truncated to zero', async () => {
  request.mockResolvedValue(response(payload()));
  await fetchCourseWeather({ lat: 28.0043, lon: -0.00009 });
  expect(request.mock.calls[0][0]).toContain('?lat=28.0043&lon=0.0000');
});

test('reuses an unexpired forecast per truncated point, including when offline', async () => {
  request.mockResolvedValueOnce(response(payload()));
  await fetchCourseWeather(point);
  jest.setSystemTime(Date.parse(expires) - 1);
  request.mockRejectedValue(new TypeError('offline'));
  await expect(fetchCourseWeather({ lat: 37.12341, lon: -127.98761 })).resolves.toEqual(forecast);
  expect(request).toHaveBeenCalledTimes(1);
  await expect(fetchCourseWeather({ ...point, lat: 37.1235 })).rejects.toMatchObject({ kind: 'offline' });
  expect(request).toHaveBeenCalledTimes(2);
});

test('shares one request across concurrent callers for the same truncated point', async () => {
  request.mockResolvedValueOnce(response(payload()));
  await expect(Promise.all([fetchCourseWeather(point), fetchCourseWeather(point)])).resolves.toEqual([forecast, forecast]);
  expect(request).toHaveBeenCalledTimes(1);
});

test('revalidates with the exact Last-Modified and caches a 304 using the new Expires', async () => {
  const newExpires = 'Tue, 08 Dec 2026 03:00:00 GMT';
  const unchanged = response(null, 304, { Expires: newExpires });
  request.mockResolvedValueOnce(response(payload())).mockResolvedValueOnce(unchanged);
  await fetchCourseWeather(point);
  jest.setSystemTime(new Date(expires));
  await expect(fetchCourseWeather(point)).resolves.toEqual(forecast);
  expect(request.mock.calls[1][1]?.headers).toMatchObject({ 'If-Modified-Since': lastModified });
  expect(unchanged.json).not.toHaveBeenCalled();
  jest.setSystemTime(Date.parse(newExpires) - 1);
  await expect(fetchCourseWeather(point)).resolves.toEqual(forecast);
  expect(request).toHaveBeenCalledTimes(2);
  jest.setSystemTime(new Date(newExpires));
  request.mockResolvedValueOnce(response(payload()));
  await fetchCourseWeather(point);
  expect(request.mock.calls[2][1]?.headers).toMatchObject({ 'If-Modified-Since': lastModified });
});

test('chooses the latest entry at or before now even if the entries are out of order', async () => {
  request.mockResolvedValue(response(payload([hourly('2026-12-08T02:00:00Z', 8), sample, hourly('2026-12-08T00:00:00Z', 2)])));
  await expect(fetchCourseWeather(point)).resolves.toEqual(forecast);
});

test('uses the first entry when all entries are in the future and falls back to the 6-hour forecast', async () => {
  const future = '2026-12-08T02:00:00Z';
  const longerPeriod = { details: { precipitation_amount: 1.2 }, summary: { symbol_code: 'lightsleet' } };
  request.mockResolvedValue(response({ properties: { meta: { updated_at: updatedAt }, timeseries: [
    { time: future, data: { instant: { details: { air_temperature: 5 } }, next_6_hours: longerPeriod } },
    hourly('2026-12-08T03:00:00Z', 8),
  ] } }));
  await expect(fetchCourseWeather(point)).resolves.toEqual({
    forecastAt: future, updatedAt, airTemperatureC: 5, precipitationMm: 1.2, precipitationHours: 6, symbol: 'lightsleet',
  });
});

test('aborts after ten seconds and reports a typed timeout', async () => {
  request.mockImplementation((_url, options) => new Promise((_, reject) => {
    options?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
  }));
  const result = fetchCourseWeather(point);
  const rejection = expect(result).rejects.toMatchObject({ name: 'WeatherError', kind: 'timeout' });
  await jest.advanceTimersByTimeAsync(9_999);
  expect(request.mock.calls[0][1]?.signal?.aborted).toBe(false);
  await jest.advanceTimersByTimeAsync(1);
  await rejection;
  expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
});

test('reports a typed network error and allows another user request', async () => {
  request.mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce(response(payload()));
  await expect(fetchCourseWeather(point)).rejects.toBeInstanceOf(WeatherError);
  await expect(fetchCourseWeather(point)).resolves.toEqual(forecast);
});

test('reports HTTP status and malformed forecasts through typed errors', async () => {
  request.mockResolvedValueOnce(response(null, 403)).mockResolvedValueOnce(response(payload([])));
  await expect(fetchCourseWeather(point)).rejects.toMatchObject({ name: 'WeatherError', kind: 'http', status: 403 });
  await expect(fetchCourseWeather(point)).rejects.toMatchObject({ name: 'WeatherError', kind: 'payload' });
  expect(Storage.setItemAsync).not.toHaveBeenCalled();
});

test('does not start a network request when the app backgrounds during cache lookup', async () => {
  const result = fetchCourseWeather(point);
  AppState.currentState = 'background';
  await expect(result).rejects.toMatchObject({ kind: 'paused' });
  expect(request).not.toHaveBeenCalled();
});

test('moves to the hour at hand from the cached series, also after a 304', async () => {
  const later = { ...forecast, forecastAt: '2026-12-08T02:00:00Z', airTemperatureC: -1 };
  request.mockResolvedValueOnce(response(payload([sample, hourly('2026-12-08T02:00:00Z', -1), hourly('2026-12-08T03:00:00Z', -2)])))
    .mockResolvedValueOnce(response(null, 304, { Expires: 'Tue, 08 Dec 2026 04:00:00 GMT' }));
  await expect(fetchCourseWeather(point)).resolves.toEqual(forecast);
  jest.setSystemTime(Date.parse('2026-12-08T01:59:00Z'));
  await expect(fetchCourseWeather(point)).resolves.toEqual(forecast);
  jest.setSystemTime(new Date(expires));
  await expect(fetchCourseWeather(point)).resolves.toEqual(later);
  expect(request).toHaveBeenCalledTimes(2);
});

test('a cancelled request when the app leaves the screen is reported as paused, not as a network failure', async () => {
  let change: ((state: string) => void) | undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, listener: (state: string) => void) => {
    change = listener;
    return { remove: jest.fn() };
  }) as unknown as typeof AppState.addEventListener);
  request.mockImplementation((_url, options) => new Promise((_, reject) => {
    options?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
  }));
  const result = fetchCourseWeather(point);
  await jest.advanceTimersByTimeAsync(0);
  change?.('background');
  await expect(result).rejects.toMatchObject({ kind: 'paused' });
});
