import * as Location from 'expo-location';
import { AndroidImportance, getNotificationChannelAsync, getPermissionsAsync, requestPermissionsAsync } from 'expo-notifications';
import { Platform } from 'react-native';
import { channelId, ensureChannel } from './notifications';

export async function readPermissions() {
  const [fg, bg, notification, services, channel] = await Promise.all([
    Location.getForegroundPermissionsAsync(), Location.getBackgroundPermissionsAsync(),
    getPermissionsAsync(), Location.hasServicesEnabledAsync(),
    Platform.OS === 'android' && Number(Platform.Version) >= 26
      ? getNotificationChannelAsync(channelId) : Promise.resolve(null),
  ]);
  const precise = fg.granted && (fg.android?.accuracy === 'fine' || fg.ios?.accuracy === 'full');
  const blocked = channel?.importance === AndroidImportance.NONE;
  const ready = services && precise && bg.granted && notification.granted && !blocked;
  return { fg, bg, notification, services, precise, blocked, ready };
}
export type PermissionState = Awaited<ReturnType<typeof readPermissions>>;
export function permissionSummary(p: PermissionState) {
  if (!p.services) return '기기 위치 꺼짐';
  if (!p.fg.granted) return '앱 사용 중 위치 필요';
  if (!p.precise) return '대략적 위치 · 정밀 위치 필요';
  if (!p.notification.granted) return '알림 권한 필요';
  if (p.blocked) return '근처 고갯길 알림 채널 차단됨';
  if (!p.bg.granted) return '항상 위치 허용 필요';
  return '정밀 위치 · 항상 허용 · 알림 허용';
}

// Called only from the explicit second-step button, after the Android settings explanation is visible.
export async function requestNearbyPermissions() {
  const state = await readPermissions();
  if (!state.precise || !state.services) return;
  await ensureChannel();
  if (!state.notification.granted) {
    if (!state.notification.canAskAgain || !(await requestPermissionsAsync()).granted) return;
  }
  if (!state.blocked && !state.bg.granted && state.bg.canAskAgain) await Location.requestBackgroundPermissionsAsync();
}
