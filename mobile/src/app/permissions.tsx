import app from '../../app.json';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { Linking, Platform, Text, View } from 'react-native';
import { configureNearby, refreshRegistration } from '@/adapters/geofence';
import { requestNearbyPermissions } from '@/adapters/proximityPermissions';
import { NearbyPage, Row, s } from '@/proximity/NearbyPage';
import { usePreferences } from '@/proximity/usePreferences';
import { writeDisplay } from '@/storage/proximity';
import { ActionButton } from '@/ui/ActionButton';
import { CatalogOption } from '@/ui/CatalogOption';

export default function Permissions() {
  const { radius } = useLocalSearchParams<{ radius?: string }>();
  const { permissions: p, values, status, busy, act, message } = usePreferences();
  const selected = radius === '500' ? 500 : radius === '3000' ? 3000 : radius === '1000' ? 1000 : values?.radius_m ?? 1000;
  const settingsNeeded = p && ((!p.precise && p.fg.canAskAgain === false) ||
    (!p.bg.granted && p.bg.canAskAgain === false) || (!p.notification.granted && p.notification.canAskAgain === false));
  const fgText = !p ? '확인 중' : p.fg.granted ? '허용' : p.fg.status === 'undetermined' ? '미요청' : '거부됨';
  const alertUnavailable = busy ? '변경 중' : !values || !p ? '확인 중' : !p.services ? '기기 위치가 꺼져 있어요' :
    !p.precise ? '정밀 위치가 필요해요' : null;
  return <NearbyPage section="PERMISSIONS" footer={<>
    <ActionButton label="둘러보기" variant="secondary"
      onPress={() => router.canGoBack() ? router.back() : router.replace('/explore')} />
    <ActionButton label="주변 코스 보기" variant="secondary" onPress={() => router.push('/nearby')} />
  </>}>
    <Text style={s.caption}>위치와 알림</Text>
    <Text accessibilityRole="header" style={s.title}>주변 코스를 찾을까요?</Text>
    <Text style={s.caption}>위치는 이 기기 안에서만 계산하고, 앱이 서버로 보내지 않아요.</Text>
    <View style={s.panel}>
      <Text style={s.name}>① 앱 사용 중 위치</Text>
      <Row label="주변 코스 찾기" value={fgText} />
      <CatalogOption label="앱 사용 중 위치 허용" disabled={busy || !p || p.precise || !p.fg.canAskAgain}
        disabledLabel={'앱 사용 중 위치 · ' + (p?.precise ? '허용됨' : busy || !p ? '확인 중' : '기기 설정에서 허용')}
        onPress={() => void act(async () => { await Location.requestForegroundPermissionsAsync(); await refreshRegistration(); })} />
    </View>
    <View style={s.panel}>
      <Text style={s.name}>② 근처 도착 알림</Text>
      <Text style={s.caption}>선택한 반경 안에 들어오면 한 번 알려드려요. 근처 코스 알림을 위해 앱을 쓰지 않을 때도 위치를 사용합니다.</Text>
      {Platform.OS === 'android' && Number(Platform.Version) >= 30 &&
        <Text style={s.caption}>다음 단계에서 기기 설정이 열리면 위치 권한을 ‘항상 허용’으로 선택하세요.</Text>}
      <Row label="알림 / 항상 위치" value={p ? `${p.notification.granted ? '허용' : '미허용'} / ${p.bg.granted ? '허용' : '미허용'}` : '확인 중'} />
      <View style={s.choices}>
        <ActionButton variant="primary" disabled={alertUnavailable !== null}
          label={alertUnavailable ? `근처 도착 알림 · ${alertUnavailable}` : values?.near_enabled && p?.ready ? '알림 등록 갱신' : '근처 도착 알림 켜기'}
          onPress={() => void act(async () => {
            await requestNearbyPermissions();
            await configureNearby(true, selected);
          })} />
      </View>
      <Text style={s.caption}>{status}</Text>
      <View style={s.row}>
        <Text style={s.name}>알림에 코스 이름 보이기</Text>
        <CatalogOption label={!values ? '확인 중' : values.private_notification ? '꺼짐' : '켜짐'} disabled={!values || busy}
          selected={!!values && !values.private_notification}
          accessibilityLabel={`알림에 코스 이름 보이기, ${!values ? '확인 중' : values.private_notification ? '꺼짐' : '켜짐'}`}
          onPress={() => { if (values) void act(() => writeDisplay('private_notification', !values.private_notification)); }} />
      </View>
      <Text style={s.caption}>켜면 코스 이름과 한 줄 소개가 보여요. 끄면 ‘{app.expo.name}’ 알림에 둘 다 표시하지 않아요.</Text>
    </View>
    <View style={s.panel}>
      <Text style={s.name}>③ 위치 정확도</Text>
      <Row label="현재 위치" value={!p ? '확인 중' : !p.services ? '기기 위치 꺼짐' : !p.fg.granted ? '미허용' : p.precise ? '정밀 위치' : '대략적 위치'} />
      {p && !p.precise && <Text style={s.caption}>근처 도착 알림에는 정밀 위치가 필요해요.</Text>}
      {p?.blocked && <Text style={s.caption}>기기 알림 설정에서 ‘근처 코스’ 채널을 허용하세요.</Text>}
      {settingsNeeded && <CatalogOption label="기기 설정 열기" disabled={busy} disabledLabel="기기 설정 열기 · 변경 중"
        onPress={() => void act(() => Linking.openSettings())} />}
    </View>
    <CatalogOption label="알림 설정" onPress={() => router.push('/settings')} />
    {!!message && <Text accessibilityRole="alert" style={s.note}>{message}</Text>}
  </NearbyPage>;
}
