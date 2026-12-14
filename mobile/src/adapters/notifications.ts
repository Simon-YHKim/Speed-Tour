import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility } from 'expo-notifications';
import { AppState, Platform } from 'react-native';
import app from '../../app.json';
import { getAlertPlace } from '@/data/alerts';
import { createResponseHandler, nearbyId, type NearbyData } from '@/domain/proximity/response';
import { courseLine, nearbyTitle } from '@/domain/proximity/copy';
import { claimOpen, finishRequest, muteVisit, suppressPendingRequests, type Receipt } from '@/storage/proximity';
import { isQuietHour, readQuietHours } from '@/storage/quietHours';

export const channelId = 'nearby-courses';
const silentChannelId = 'nearby-courses-silent';
export async function ensureChannel() {
  if (Platform.OS === 'android' && Number(Platform.Version) >= 26) {
    await Notifications.setNotificationChannelAsync(channelId, { name: '근처 코스',
      importance: AndroidImportance.DEFAULT, sound: 'nearby.wav',
      lockscreenVisibility: AndroidNotificationVisibility.PRIVATE });
  }
}

type Banner = { venueId: string; identifier: string };
let banner: Banner | null = null;
const listeners = new Set<() => void>();
export const currentBanner = () => banner;
export function subscribeBanner(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
export function setBanner(value: Banner | null) {
  banner = value;
  for (const fn of listeners) fn();
}
// The newest visit wins, so a banner left over from a course the user drove past never blocks the next one.
function showBanner(value: Banner) {
  if (banner?.identifier !== value.identifier) setBanner(value);
}
export function expireBanner(venueId: string, currentVisit?: number) {
  if (banner?.venueId === venueId && (currentVisit === undefined || banner.identifier !== nearbyId(venueId, currentVisit))) {
    setBanner(null);
  }
}

if (Platform.OS !== 'web') Notifications.setNotificationHandler({
  handleNotification: async ({request}) => {
    const data = request.content.data ?? {};
    const inApp = AppState.currentState === 'active' && data.kind === 'nearby' &&
      typeof data.venueId === 'string' && !!getAlertPlace(data.venueId)?.alert;
    // The app may have returned between scheduling and the OS presentation callback.
    if (inApp) showBanner({ venueId: String(data.venueId), identifier: request.identifier });
    return { shouldShowBanner: !inApp, shouldShowList: !inApp,
      shouldPlaySound: !inApp && (data.kind !== 'nearby' || Boolean(request.content.sound)), shouldSetBadge: data.kind !== 'nearby' };
  },
});

export async function deliver(receipt: Receipt) {
  if (receipt.delivery === 'in_app') {
    showBanner({ venueId: receipt.id, identifier: receipt.identifier });
    return;
  }
  const data: NearbyData = { v: 1, kind: 'nearby', venueId: receipt.id, visitId: receipt.seq };
  try {
    // If the setting cannot be read, still post without interrupting the user.
    const setting = await readQuietHours().catch(() => null);
    const quiet = setting === null || isQuietHour(setting, new Date());
    const android = Platform.OS === 'android';
    if (quiet && android && Number(Platform.Version) >= 26) {
      await Notifications.setNotificationChannelAsync(silentChannelId, { name: '근처 코스 · 방해 금지 시간',
        importance: AndroidImportance.LOW, sound: null, enableVibrate: false,
        lockscreenVisibility: AndroidNotificationVisibility.PRIVATE });
    }
    const place = receipt.privateContent === false ? getAlertPlace(receipt.id) : undefined;
    await Notifications.scheduleNotificationAsync({ identifier: receipt.identifier,
      content: {
        title: place ? nearbyTitle(place.name) : app.expo.name,
        body: (place && courseLine(place.id)) ?? '근처에 드라이브 코스가 있어요.',
        data, sound: quiet ? false : 'nearby.wav',
      },
      trigger: android ? { channelId: quiet ? silentChannelId : channelId } : null });
  } catch (error) {
    await finishRequest(receipt.identifier, false);
    throw error;
  }
  // A DB failure after OS acceptance must leave the dispatching receipt intact.
  await finishRequest(receipt.identifier, true);
}

export async function cleanNearbyNotifications(clearBanner: boolean) {
  if (clearBanner) setBanner(null);
  await suppressPendingRequests();
  const owned = (r: Notifications.NotificationRequest) => r.identifier.startsWith('near/') && r.content.data?.kind === 'nearby';
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const r of scheduled.filter(owned)) await Notifications.cancelScheduledNotificationAsync(r.identifier);
  const presented = await Notifications.getPresentedNotificationsAsync();
  for (const { request } of presented) if (owned(request)) await Notifications.dismissNotificationAsync(request.identifier);
}
export async function closeVisitAlert(id: string, seq: number) {
  await muteVisit(id, seq);
  const identifier = nearbyId(id, seq);
  if (banner?.identifier === identifier) setBanner(null);
  await Notifications.dismissNotificationAsync(identifier);
}

let navigate: ((id: string | null) => void) | undefined;
let waiting: string | null | undefined;
function openWhenReady(id: string | null) {
  if (navigate) navigate(id);
  else waiting = id;
}
export function listenForTaps(open: (id: string | null) => void) {
  navigate = open;
  if (waiting !== undefined) { const id = waiting; waiting = undefined; open(id); }
  const handle = createResponseHandler(Notifications.DEFAULT_ACTION_IDENTIFIER,
    id => !!getAlertPlace(id)?.alert, claimOpen, openWhenReady);
  const receive = (response: Notifications.NotificationResponse) => {
    const r = response.notification.request;
    void handle({ identifier: r.identifier, action: response.actionIdentifier, data: r.content.data ?? {} })
      .catch(() => openWhenReady(null));
  };
  const sub = Notifications.addNotificationResponseReceivedListener(receive);
  const initial = Notifications.getLastNotificationResponse();
  if (initial) receive(initial);
  return () => { if (navigate === open) navigate = undefined; sub.remove(); };
}
