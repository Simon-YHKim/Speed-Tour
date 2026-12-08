import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { AppState, Platform } from 'react-native';
import { dataVersion } from '@/data/generated/winding.json';
import { windingCourses } from '@/data/winding';
import { identifier, movedRegistrationDistance, sameRegions, selectRegions, type Radius, type Region } from '@/domain/proximity/regions';
import type { Occupancy } from '@/domain/proximity/visit';
import { haversineKm, type Coordinate } from '@/geo/nearby';
import * as store from '@/storage/proximity';
import { getTripVenue, listSaved, subscribeSaved } from '@/storage/saved';
import { cleanNearbyNotifications, currentBanner, deliver, ensureChannel, expireBanner } from './notifications';
import { permissionSummary, readPermissions } from './proximityPermissions';

const task = 'roadbook-nearby';
let tail: Promise<unknown> = Promise.resolve();
function serial<T>(work: () => Promise<T>) {
  const next = tail.then(work);
  tail = next.catch(() => {});
  return next;
}

let status = '확인 중';
const listeners = new Set<() => void>();
export const registrationStatus = () => status;
export function subscribeStatus(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
function report(message: string) {
  status = message;
  for (const fn of listeners) fn();
}

let foreground = false;
let watch: Location.LocationSubscription | undefined;
let watchGeneration = 0;
let lastCenter: Coordinate | null = null;
let wanted: Region[] = [];
let foregroundOnly = false;
let retryNative = false;
let lastSample = -Infinity;
const outsideCounts = new Map<string, number>();
const observedInside = new Set<string>();

function stopWatch() {
  watchGeneration++;
  watch?.remove();
  watch = undefined;
  outsideCounts.clear();
  observedInside.clear();
  lastSample = -Infinity;
}
function coordinate(fix: Location.LocationObject | null) {
  if (!fix || fix.mocked || !(fix.coords.accuracy !== null && fix.coords.accuracy >= 0 && fix.coords.accuracy <= 50) ||
    !Number.isFinite(fix.timestamp) || fix.timestamp > Date.now() || Date.now() - fix.timestamp >= 20_000 ||
    !(Math.abs(fix.coords.latitude) <= 90 && Math.abs(fix.coords.longitude) <= 180)) return null;
  return { lat: fix.coords.latitude, lon: fix.coords.longitude };
}

async function onPosition(fix: Location.LocationObject, generation: number) {
  if (!foreground || generation !== watchGeneration || fix.timestamp <= lastSample) return;
  const point = coordinate(fix);
  if (!point) { outsideCounts.clear(); return; }
  lastSample = fix.timestamp;
  if (movedRegistrationDistance(lastCenter, point)) await reconcile(fix);
  if (!foreground || generation !== watchGeneration) return;
  for (const r of wanted) {
    if (!foreground || generation !== watchGeneration) return;
    const meters = haversineKm(point, r) * 1000;
    if (meters > r.radius + 200) {
      observedInside.delete(r.id);
      const count = outsideCounts.get(r.id) ?? 0;
      if (count === 1) {
        await store.observeRegion(r, 'confirmed_outside', 'in_app', false);
        expireBanner(r.id);
      }
      outsideCounts.set(r.id, Math.min(count + 1, 2));
    } else {
      outsideCounts.delete(r.id);
      if (foregroundOnly && meters <= r.radius && !observedInside.has(r.id)) {
        const receipt = await store.observeRegion(r, 'enter', 'in_app', false);
        if (receipt) await deliver(receipt);
        observedInside.add(r.id);
      }
    }
  }
}

async function startWatch() {
  if (!foreground || watch) return;
  const generation = watchGeneration;
  const subscription = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High,
    distanceInterval: 0, timeInterval: 15_000, mayShowUserSettingsDialog: false }, fix => {
    void serial(() => onPosition(fix, generation)).catch(reportFailure);
  });
  if (foreground && watchGeneration === generation) watch = subscription;
  else subscription.remove();
}

function reportFailure() { report('알림 상태를 확인하지 못했어요. 다시 갱신해 주세요.'); }

async function selectCandidates(center: Coordinate | null, radius: Radius) {
  const [trip, saved, rules] = await Promise.all([getTripVenue(), listSaved(), store.venuePreferences()]);
  const savedIds = new Set(saved.map(v => v.venue_id));
  const favorites = [...rules.ranked.filter(id => savedIds.has(id)), ...savedIds];
  return selectRegions(windingCourses, trip, favorites, rules.muted, center, radius, dataVersion, Date.now());
}

async function stopRegions() {
  try { await Location.stopGeofencingAsync(task); }
  catch (error) {
    // SDK 58 Android requires background permission even to stop a geofence. Its task manager
    // can still unregister this specific consumer after the user revokes the permission.
    if ((await Location.getBackgroundPermissionsAsync()).granted) throw error;
    if (await TaskManager.isTaskRegisteredAsync(task)) await TaskManager.unregisterTaskAsync(task);
  }
}

async function reconcile(sample?: Location.LocationObject) {
  const p = await store.readPreferences();
  const perms = p.near_enabled ? await readPermissions() : null;
  const canLocate = !!(perms?.precise && perms.services);
  const canRegister = !!perms?.ready;
  if (!canLocate) {
    stopWatch();
    wanted = [];
    lastCenter = null;
  }
  // A failure to dismiss a delivered notice must not keep a location watch or native fence alive.
  let cleanupError: unknown;
  if (!canRegister) {
    try { await cleanNearbyNotifications(!canLocate); }
    catch (error) { cleanupError = error; }
  }
  const prior = await store.registry();
  const started = canRegister ? await Location.hasStartedGeofencingAsync(task) : await TaskManager.isTaskRegisteredAsync(task);
  const fix = canLocate ? sample ?? await Location.getLastKnownPositionAsync({ maxAge: 20_000, requiredAccuracy: 50 }).catch(() => null) : null;
  const point = coordinate(fix);
  const center = canLocate ? point ?? lastCenter : null;
  const candidates = canLocate ? await selectCandidates(center, p.radius_m) : [];
  const desiredBefore = prior.flatMap(r => r.desired_revision && r.desired_radius_m
    ? [{ id: r.venue_id, revision: r.desired_revision, radius: r.desired_radius_m }] : []);
  const grantedBefore = prior.flatMap(r => r.granted_revision && r.granted_radius_m
    ? [{ id: r.venue_id, revision: r.granted_revision, radius: r.granted_radius_m }] : []);
  const regions = candidates.map(r => {
    const revision = desiredBefore.find(old => old.id === r.id)?.revision;
    return revision && revision.split('@')[0] === dataVersion ? { ...r, revision } : r;
  });
  const desiredChanged = !sameRegions(regions, desiredBefore);
  const native = canRegister ? regions : [];
  const replace = !sameRegions(native, grantedBefore) || started !== !!native.length || (retryNative && !!native.length);
  if (replace && native.length) {
    // An anchor reinstalled at the very same radius must reject queued events from its former registration.
    const revision = dataVersion + '@' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    for (const region of native) region.revision = revision;
  }
  if (desiredChanged || (replace && native.length)) await store.saveDesired(regions);
  if (replace || desiredChanged) {
    // A re-registration emits a fresh initial state for every native region.
    const baselines = new Map<string, Occupancy>();
    for (const r of regions) {
      if (replace || !desiredBefore.some(old => sameRegions([old], [r]))) {
        const distance = point ? haversineKm(point, r) * 1000 : null;
        const error = fix?.coords.accuracy ?? 0;
        baselines.set(r.id, distance === null ? 'unknown' : distance + error <= r.radius ? 'inside'
          : distance - error > r.radius ? 'outside' : 'unknown');
      }
    }
    if (replace) {
      if (native.length) {
        await ensureChannel();
        await Location.startGeofencingAsync(task, native.map(r => ({ identifier: identifier(r), latitude: r.lat,
          longitude: r.lon, radius: r.radius, notifyOnEnter: true, notifyOnExit: true })));
      } else if (started) await stopRegions();
    }
    await store.saveGranted(native, baselines);
    retryNative = false;
    outsideCounts.clear();
    observedInside.clear();
  }
  wanted = regions;
  foregroundOnly = !canRegister;
  lastCenter = center;
  if (canLocate) await startWatch();
  if (cleanupError) throw cleanupError;
  const lastRegistration = replace ? Date.now() : prior.find(r => r.granted_revision)?.updated_utc_ms;
  const area = windingCourses.find(course => course.id === native[0]?.id)?.region;
  report(!p.near_enabled ? '꺼짐' : !canRegister && perms ? '앱을 닫으면 알림 꺼짐 · ' + permissionSummary(perms)
    : native.length ? `알림 대상 ${native.length}곳 · ${area ?? ''}\n마지막 등록 ${new Date(lastRegistration ?? Date.now()).toLocaleString('ko-KR')}`
    : '위치 또는 목적지 대기');
}

export function refreshRegistration() {
  return serial(() => reconcile()).catch(error => { reportFailure(); throw error; });
}
export function configureNearby(enabled: boolean, radius: Radius) {
  return serial(async () => {
    await store.writeNearby(enabled, radius);
    await reconcile();
  }).catch(error => { reportFailure(); throw error; });
}
export function startNearbyLifecycle() {
  function active(state: string | null | undefined) {
    foreground = state === 'active';
    if (foreground) void refreshRegistration().catch(() => {});
    else stopWatch();
  }
  active(AppState.currentState);
  const app = AppState.addEventListener('change', active);
  const saved = subscribeSaved(() => { if (foreground) void refreshRegistration().catch(() => {}); });
  return () => { foreground = false; stopWatch(); app.remove(); saved(); };
}

type FenceEvent = { eventType: Location.GeofencingEventType; region: Location.LocationRegion };
if (Platform.OS !== 'web') TaskManager.defineTask<FenceEvent>(task, async ({ data, error, executionInfo }) => {
  if (error) { retryNative = true; reportFailure(); return; }
  const { region, eventType } = data;
  const match = /^venue:([\w-]+):([^:]+)$/.exec(region.identifier ?? '');
  if (!match || match[2].split('@')[0] !== dataVersion || ![500,1000,3000].includes(region.radius) ||
    (eventType !== Location.GeofencingEventType.Enter && eventType !== Location.GeofencingEventType.Exit)) return;
  const id = match[1];
  await serial(async () => {
    const perms = await readPermissions();
    const inApp = (AppState.currentState ?? executionInfo.appState) === 'active';
    outsideCounts.delete(id);
    observedInside.delete(id);
    const receipt = await store.observeRegion({ id, revision: match[2], radius: region.radius as Radius },
      eventType === Location.GeofencingEventType.Enter ? 'enter' : 'exit',
      !perms.services || !perms.precise ? 'suppressed' : inApp ? 'in_app' : perms.ready ? 'dispatching' : 'suppressed', true);
    if (eventType === Location.GeofencingEventType.Enter && currentBanner()?.venueId === id) {
      const seq = receipt?.seq ?? (await store.readVisit(id))?.visit_seq;
      if (seq !== undefined) expireBanner(id, seq);
    }
    if (receipt) await deliver(receipt);
    if (!perms.ready) await reconcile();
  });
});
