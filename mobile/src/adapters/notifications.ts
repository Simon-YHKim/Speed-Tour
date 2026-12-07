import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility } from 'expo-notifications';
import { AppState, Platform } from 'react-native';
import { getWindingCourse } from '@/data/winding';
import { createResponseHandler, nearbyId, type NearbyData } from '@/domain/proximity/response';
import { withSubject } from '@/format/particle';
import { claimOpen, finishRequest, muteVisit, suppressPendingRequests, type Receipt } from '@/storage/proximity';

export const channelId = 'nearby-courses';
export async function ensureChannel() {
  if (Platform.OS === 'android' && Number(Platform.Version) >= 26) {
    await Notifications.setNotificationChannelAsync(channelId, { name: '근처 고갯길',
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

if (Platform.OS !== 'web') Notifications.setNotificationHandler({
  handleNotification: async ({request}) => {
    const data = request.content.data ?? {};
    const inApp = AppState.currentState === 'active' && data.kind === 'nearby' &&
      typeof data.venueId === 'string' && !!getWindingCourse(data.venueId)?.alert;
    // The app may have returned between scheduling and the OS presentation callback.
    if (inApp) setBanner({ venueId: String(data.venueId), identifier: request.identifier });
    return { shouldShowBanner: !inApp, shouldShowList: !inApp, shouldPlaySound: !inApp, shouldSetBadge: data.kind !== 'nearby' };
  },
});

export async function deliver(receipt: Receipt) {
  if (receipt.delivery === 'in_app') {
    setBanner({ venueId: receipt.id, identifier: receipt.identifier });
    return;
  }
  const data: NearbyData = { v: 1, kind: 'nearby', venueId: receipt.id, visitId: receipt.seq };
  try {
    await Notifications.scheduleNotificationAsync({ identifier: receipt.identifier,
      content: { title: receipt.privateContent ? '랠리 로드북' : `${withSubject(getWindingCourse(receipt.id)?.name ?? '코스')} 근처에 있어요`,
        body: receipt.privateContent ? '앱에서 근처 코스를 확인하세요.' : '코스와 진입점을 확인하세요.',
        data, sound: 'nearby.wav' },
      trigger: Platform.OS === 'android' ? { channelId } : null });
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
    id => !!getWindingCourse(id)?.alert, claimOpen, openWhenReady);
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
