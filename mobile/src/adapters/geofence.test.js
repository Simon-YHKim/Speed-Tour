import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { DatabaseSync } from 'node:sqlite';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Storage } from 'expo-sqlite/kv-store';
import * as TaskManager from 'expo-task-manager';
import { AppState, Platform } from 'react-native';
import kit from '../../../_source/RallyRoadbook_v2.1/tests/notification-scenarios.json';
import { migrations } from '@/data/generated/migrations.json';
import { dataVersion } from '@/data/generated/winding.json';
import { selectRegions } from '@/domain/proximity/regions';
import { getWindingCourse } from '@/data/winding';
import { getDatabase } from '@/storage/database';
import { claimOpen, isVenueMuted, muteVisit, readVisit, registry, setVenueMuted, venuePreferences, writeDisplay } from '@/storage/proximity';
import { configureNearby, refreshRegistration, startNearbyLifecycle } from './geofence';
import { currentBanner, listenForTaps, setBanner } from './notifications';
import { readPermissions } from './proximityPermissions';

jest.mock('@/storage/database', () => ({ getDatabase: jest.fn() }));
jest.mock('expo-sqlite/kv-store', () => ({ Storage: { getItemAsync: jest.fn() } }));
jest.mock('expo-task-manager', () => ({ defineTask: jest.fn(), isTaskRegisteredAsync: jest.fn(), unregisterTaskAsync: jest.fn() }));
jest.mock('./proximityPermissions', () => ({ readPermissions: jest.fn(), permissionSummary: () => '권한 필요' }));
jest.mock('expo-location', () => ({
  GeofencingEventType: { Enter: 1, Exit: 2 }, Accuracy: { High: 4 },
  getLastKnownPositionAsync: jest.fn(), hasStartedGeofencingAsync: jest.fn(), startGeofencingAsync: jest.fn(),
  stopGeofencingAsync: jest.fn(), watchPositionAsync: jest.fn(), getBackgroundPermissionsAsync: jest.fn(),
}));
jest.mock('expo-notifications', () => ({
  AndroidImportance: { LOW: 3, DEFAULT: 5 }, AndroidNotificationVisibility: { PRIVATE: 2 }, DEFAULT_ACTION_IDENTIFIER: 'tap',
  setNotificationHandler: jest.fn(), scheduleNotificationAsync: jest.fn(), setNotificationChannelAsync: jest.fn(),
  getPresentedNotificationsAsync: jest.fn(), getAllScheduledNotificationsAsync: jest.fn(),
  dismissNotificationAsync: jest.fn(), cancelScheduledNotificationAsync: jest.fn(),
  getLastNotificationResponse: jest.fn(), addNotificationResponseReceivedListener: jest.fn(),
}));

// The fixture names a circuit outside phase one. Replay its events at a bundled winding venue.
const id = 'JP01';
const region = { identifier: `venue:${id}:${dataVersion}`, radius: 1000 };
const taskBody = TaskManager.defineTask.mock.calls[0][1];
const permissions = { ready: true, precise: true, services: true };
let sqlite, now, started;
let previousAppState;
const args = values => Array.isArray(values[0]) ? values[0] : values;
beforeEach(() => {
  jest.clearAllMocks();
  setBanner(null);
  previousAppState = AppState.currentState;
  AppState.currentState = 'background';
  now = Date.UTC(2026, 11, 8);
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  started = false;
  sqlite = new DatabaseSync(':memory:');
  for (const m of migrations) sqlite.exec(m.sql);
  sqlite.prepare('UPDATE preferences SET trip_venue_id=?').run(id);
  const db = {
    execAsync: async sql => sqlite.exec(sql),
    runAsync: async (sql, ...v) => sqlite.prepare(sql).run(...args(v)),
    getFirstAsync: async (sql, ...v) => sqlite.prepare(sql).get(...args(v)) ?? null,
    getAllAsync: async (sql, ...v) => sqlite.prepare(sql).all(...args(v)),
    withExclusiveTransactionAsync: async work => {
      sqlite.exec('BEGIN');
      try { await work(db); sqlite.exec('COMMIT'); }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
  getDatabase.mockResolvedValue(db);
  Storage.getItemAsync.mockResolvedValue(null);
  readPermissions.mockResolvedValue(permissions);
  Location.getLastKnownPositionAsync.mockResolvedValue(null);
  Location.hasStartedGeofencingAsync.mockImplementation(async () => started);
  TaskManager.isTaskRegisteredAsync.mockImplementation(async () => started);
  Location.startGeofencingAsync.mockImplementation(async (_task, regions) => {
    started = true;
    const registered = regions.find(r => r.identifier.startsWith('venue:' + id + ':'));
    if (registered) region.identifier = registered.identifier;
  });
  Location.stopGeofencingAsync.mockImplementation(async () => { started = false; });
  Notifications.getAllScheduledNotificationsAsync.mockResolvedValue([]);
  Notifications.getPresentedNotificationsAsync.mockResolvedValue([]);
  Notifications.addNotificationResponseReceivedListener.mockReturnValue({ remove: jest.fn() });
});
afterEach(() => { sqlite.close(); AppState.currentState = previousAppState; jest.restoreAllMocks(); });

async function event(enter, target = region) {
  await taskBody({ data: { region: target, eventType: enter ? 1 : 2 }, executionInfo: {} });
}
const sessions = () => sqlite.prepare('SELECT count(*) n FROM sessions').get().n;
async function tapLast() {
  const request = Notifications.scheduleNotificationAsync.mock.lastCall[0];
  const response = { actionIdentifier: 'tap', notification: { request } };
  Notifications.getLastNotificationResponse.mockReturnValue(response);
  const open = jest.fn();
  const stop = listenForTaps(open);
  Notifications.addNotificationResponseReceivedListener.mock.lastCall[0](response);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(open.mock.calls).toEqual([[id]]);
  stop();
  expect(await claimOpen(request.identifier)).toBe('duplicate');
}

it.each(kit.cases)('$id', async ({ id: scenario, events, expectedNativeRequests }) => {
  if (scenario !== 'demo') {
    await configureNearby(true, 1000);
    // Cases starting with a crossing imply an existing registration known to be outside.
    if (!events.some(e => e.startsWith('initial_'))) await event(false);
  }
  for (const step of events) {
    switch (step) {
      case 'register': await refreshRegistration(); break;
      case 'initial_inside': case 'os_enter': case 'os_enter_duplicate': case 'os_enter_other_venue':
      case 'old_generation_enter': await event(true); break;
      case 'initial_outside': case 'os_exit': await event(false); break;
      case 'wait_7h_still_inside': now += 7 * 3600_000; await event(true); break;
      case 'wait_7h': now += 7 * 3600_000; break;
      case 'wait_30m': now += 30 * 60_000; break;
      case 'os_enter_foreground':
        AppState.currentState = 'active';
        await event(true);
        await event(true);
        expect(currentBanner()?.venueId).toBe(id);
        expect(sqlite.prepare("SELECT count(*) n FROM notification_intent WHERE state='in_app'").get().n).toBe(1);
        break;
      case 'full_registered': expect(await registry()).toHaveLength(1); break;
      case 'north_same_venue': {
        const venue = getWindingCourse(id);
        expect(selectRegions([venue, venue], id, [id], new Set(), null, 1000, dataVersion, now)).toHaveLength(1);
        break;
      }
      case 'tap': await tapLast(); break;
      case 'recording':
        sqlite.prepare("INSERT INTO sessions(session_id,mode,status,started_utc_ms) VALUES('active','road','active',?)").run(now);
        break;
      case 'notification_denied': readPermissions.mockResolvedValue({ ...permissions, ready: false }); break;
      case 'cancel_region': await configureNearby(false, 1000); break;
      case 'synthetic_enter': case 'synthetic_crossing':
        await event(true, { ...region, identifier: 'demo:' + id });
        expect(Location.startGeofencingAsync).not.toHaveBeenCalled();
        expect(await readVisit(id)).toBeNull();
        break;
      default: throw new Error('Unknown kit event: ' + step);
    }
  }
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(expectedNativeRequests);
  expect(sqlite.prepare("SELECT count(*) n FROM notification_intent WHERE state='requested'").get().n).toBe(expectedNativeRequests);
  expect(sessions()).toBe(scenario === 'drive-in-progress' ? 1 : 0);
  if (scenario === 'cross-when-background') await tapLast();
});

it('retains the last acknowledged radius on registration failure and ignores stale callbacks before and after retry', async () => {
  await configureNearby(true, 1000);
  Location.startGeofencingAsync.mockRejectedValueOnce(new Error('OS unavailable'));
  await expect(configureNearby(true, 500)).rejects.toThrow();
  expect(await registry()).toEqual([expect.objectContaining({ desired_radius_m: 500, granted_radius_m: 1000 })]);
  await event(false); await event(true);
  await refreshRegistration();
  await event(false, { ...region, radius: 500 });
  await event(true);
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  await event(true, { ...region, radius: 500 });
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
});
it('shows the course and a short description only when notification details are enabled', async () => {
  await writeDisplay('private_notification', false);
  await configureNearby(true, 1000);
  await event(false);
  await event(true);
  expect(Notifications.scheduleNotificationAsync.mock.lastCall[0].content).toMatchObject({
    title: '근처 코스 · 아키나산 · 하루나산',
    body: '《이니셜 D》에 아키나로 나온 하루나산이에요.',
  });
});

it('serializes simultaneous enters, masks content, and mutes only the current visit', async () => {
  await configureNearby(true, 1000); await event(false);
  await Promise.all([event(true), event(true)]);
  const request = Notifications.scheduleNotificationAsync.mock.lastCall[0];
  expect(request).toMatchObject({ identifier: 'near/JP01/1', content: { title: '스피드 투어',
    body: '근처에 드라이브 코스가 있어요.',
    data: { v: 1, kind: 'nearby', venueId: id, visitId: 1 } } });
  await muteVisit(id, 1);
  expect(sqlite.prepare('SELECT state FROM notification_intent').get().state).toBe('suppressed');
  await event(false);
  now += 6 * 3600_000;
  await event(true);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(2);
});

it('mutes a single venue even before registration updates and preserves its rank when unmuted', async () => {
  const other = 'SS1';
  sqlite.prepare('INSERT INTO saved_venues(venue_id) VALUES(?)').run(other);
  sqlite.prepare('INSERT INTO venue_preference(venue_id, favorite_rank) VALUES(?, 1)').run(id);
  expect(await isVenueMuted(id)).toBe(false);
  await configureNearby(true, 1000);
  const otherRegion = Location.startGeofencingAsync.mock.lastCall[1].find(r => r.identifier.startsWith(`venue:${other}:`));
  await event(false);
  await event(false, otherRegion);
  await setVenueMuted(id, true);
  expect(await isVenueMuted(id)).toBe(true);
  expect(await isVenueMuted(other)).toBe(false);
  await event(true);
  await event(true, otherRegion);
  expect(Notifications.scheduleNotificationAsync.mock.calls.map(([request]) => request.content.data.venueId)).toEqual([other]);
  expect(sqlite.prepare('SELECT state FROM notification_intent WHERE venue_id=?').get(id).state).toBe('suppressed');
  const oldRegion = { ...region };
  await refreshRegistration();
  expect((await registry()).map(row => row.venue_id)).toEqual([other]);
  await setVenueMuted(id, false);
  expect(await venuePreferences()).toEqual({ muted: new Set(), ranked: [id] });
  await refreshRegistration();
  await event(false);
  await event(true, oldRegion);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
  await event(true);
  expect(Notifications.scheduleNotificationAsync.mock.lastCall[0].content.data.venueId).toBe(id);
});

it('uses a separate low-importance Android channel with no sound or vibration during quiet hours', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.spyOn(Platform, 'Version', 'get').mockReturnValue(34);
  const hour = jest.spyOn(Date.prototype, 'getHours').mockReturnValue(0);
  Storage.getItemAsync.mockResolvedValue('22-07');
  await configureNearby(true, 1000);
  await event(false);
  await event(true);
  expect(Notifications.setNotificationChannelAsync).toHaveBeenLastCalledWith('nearby-courses-silent', expect.objectContaining({
    importance: AndroidImportance.LOW, sound: null, enableVibrate: false,
  }));
  expect(Notifications.scheduleNotificationAsync.mock.lastCall[0]).toMatchObject({
    trigger: { channelId: 'nearby-courses-silent' }, content: { sound: false },
  });
  await event(false);
  now += 7 * 3600_000;
  hour.mockReturnValue(7);
  await event(true);
  expect(Notifications.scheduleNotificationAsync.mock.lastCall[0]).toMatchObject({
    trigger: { channelId: 'nearby-courses' }, content: { sound: 'nearby.wav' },
  });
});

it('clears an in-app banner when two good fixes confirm the visit has ended', async () => {
  AppState.currentState = 'active';
  const anchor = getWindingCourse(id).alert;
  const outside = () => ({ timestamp: now++, coords: { latitude: anchor.lat + 0.02, longitude: anchor.lon, accuracy: 8 } });
  Location.getLastKnownPositionAsync.mockImplementation(async () => ({ ...outside(), timestamp: now - 1 }));
  Location.watchPositionAsync.mockResolvedValue({ remove: jest.fn() });
  const stop = startNearbyLifecycle();
  try {
    await configureNearby(true, 1000);
    await event(false);
    await event(true);
    expect(currentBanner()?.venueId).toBe(id);
    const receive = Location.watchPositionAsync.mock.lastCall[1];
    receive(outside());
    await refreshRegistration();
    expect(currentBanner()?.venueId).toBe(id);
    receive(outside());
    await refreshRegistration();
    expect((await readVisit(id)).occupancy).toBe('outside');
    expect(currentBanner()).toBeNull();
  } finally { stop(); }
});
it('marks an explicitly failed request and never reschedules a duplicate enter', async () => {
  await configureNearby(true, 1000); await event(false);
  Notifications.scheduleNotificationAsync.mockRejectedValueOnce(new Error('denied'));
  await expect(event(true)).rejects.toThrow();
  await event(true);
  expect(sqlite.prepare('SELECT state FROM notification_intent').get().state).toBe('failed');
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
});
it('disables only nearby registrations and notifications', async () => {
  await configureNearby(true, 1000);
  const requests = [{ identifier: 'near/JP01/1', content: {data: {kind:'nearby'}} },
    { identifier: 'drive/result', content: {data: {kind:'drive'}} }];
  Notifications.getAllScheduledNotificationsAsync.mockResolvedValue(requests);
  Notifications.getPresentedNotificationsAsync.mockResolvedValue(requests.map(request => ({request})));
  await configureNearby(false, 1000);
  expect(Location.stopGeofencingAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.cancelScheduledNotificationAsync.mock.calls).toEqual([['near/JP01/1']]);
  expect(Notifications.dismissNotificationAsync.mock.calls).toEqual([['near/JP01/1']]);
  expect(await registry()).toHaveLength(0);
});

it('takes a conflicting initial callback as a baseline and ignores an old generation reinstalled at the same radius', async () => {
  const anchor = getWindingCourse(id).alert;
  Location.getLastKnownPositionAsync.mockResolvedValue({ timestamp: now,
    coords: { latitude: anchor.lat + 0.02, longitude: anchor.lon, accuracy: 8 } });
  await configureNearby(true, 1000);
  expect((await readVisit(id)).occupancy).toBe('outside');
  const old = { ...region };
  await event(true);
  expect((await readVisit(id)).occupancy).toBe('inside');
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  await configureNearby(false, 1000);
  await configureNearby(true, 1000);
  expect(region.identifier).not.toBe(old.identifier);
  await event(false);
  await event(true, old);
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  await event(true);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
});

it('preserves an ambiguous dispatch after interruption and rolls back a visit when its intent cannot be inserted', async () => {
  await configureNearby(true, 1000);
  await event(false);
  sqlite.exec("CREATE TEMP TRIGGER fail_receipt BEFORE INSERT ON notification_intent BEGIN SELECT RAISE(ABORT,'full'); END");
  await expect(event(true)).rejects.toThrow('full');
  expect((await readVisit(id)).occupancy).toBe('outside');
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  sqlite.exec("DROP TRIGGER fail_receipt; CREATE TEMP TRIGGER fail_ack BEFORE UPDATE ON notification_intent BEGIN SELECT RAISE(ABORT,'interrupted'); END");
  await expect(event(true)).rejects.toThrow('interrupted');
  expect(sqlite.prepare('SELECT state FROM notification_intent').get().state).toBe('dispatching');
  await event(true);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
});

it('can start without permission and removes only the named task when Android refuses the stop after revocation', async () => {
  await refreshRegistration();
  expect(Location.hasStartedGeofencingAsync).not.toHaveBeenCalled();
  await configureNearby(true, 1000);
  readPermissions.mockResolvedValue({ ...permissions, ready: false });
  Location.stopGeofencingAsync.mockRejectedValueOnce(new Error('LocationBackgroundUnauthorizedException'));
  Location.getBackgroundPermissionsAsync.mockResolvedValue({ granted: false });
  await refreshRegistration();
  expect(TaskManager.unregisterTaskAsync.mock.calls).toEqual([['roadbook-nearby']]);
  expect((await registry())[0].granted_revision).toBeNull();
  await event(true);
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
});
