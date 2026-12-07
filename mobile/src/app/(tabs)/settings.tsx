import { router } from 'expo-router';
import { Switch, Text, View } from 'react-native';
import { configureNearby, refreshRegistration } from '@/adapters/geofence';
import { permissionSummary } from '@/adapters/proximityPermissions';
import type { Radius } from '@/domain/proximity/regions';
import { NearbyPage, Row, s } from '@/proximity/NearbyPage';
import { usePreferences } from '@/proximity/usePreferences';
import { writeDisplay, type DisplayKey } from '@/storage/proximity';
import { writeTracePreference } from '@/storage/tracePreference';
import { writeConsent } from '@/telemetry/consent';
import { monetization } from '@/telemetry/flags';
import { useConsent } from '@/telemetry/useConsent';
import { color, minTarget } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { CatalogOption } from '@/ui/CatalogOption';

const radii = [[0, '끔'], [500, '500 m'], [1000, '1 km'], [3000, '3 km']] as const;
const toggles: [DisplayKey | 'trace_enabled', string][] = [
  ['trace_enabled', '정밀 궤적 보관'], ['menu_sounds', '메뉴 소리'], ['drive_sounds', '주행 소리'],
  ['haptics_enabled', '진동'], ['reduce_motion', '동작 줄이기'], ['private_notification', '알림 내용 숨기기'],
];
const consentToggles = [
  ['analytics', '익명 사용 통계', monetization.analytics || monetization.clarity],
  ['ads', '맞춤 광고', monetization.ads],
] as const;

function MonetizationSettings({ busy, act }: { busy: boolean; act: (work: () => Promise<void>) => Promise<void> }) {
  const consent = useConsent();
  return <View style={s.panel}>
    <Text accessibilityRole="header" style={s.name}>사용 통계·광고</Text>
    {consentToggles.map(([key, label, available]) => {
      const checked = available && !!consent?.[key];
      const disabled = !available || !consent || busy;
      return <View key={key} style={s.row}>
        <Text style={s.name}>{label}</Text>
        <Switch accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked, disabled }}
          value={checked} disabled={disabled} trackColor={{ false: color.line, true: color.shared }}
          style={{ minHeight: minTarget, minWidth: minTarget }}
          onValueChange={value => void act(() => writeConsent({ [key]: value }))} />
      </View>;
    })}
  </View>;
}

export default function Settings() {
  const { values, permissions, status, busy, act, message } = usePreferences();
  function select(radius: Radius | 0) {
    if (!values) return;
    if (radius && (!values.near_enabled || !permissions?.ready)) {
      router.push({ pathname: '/permissions', params: { radius: String(radius) } });
    } else void act(() => configureNearby(!!radius, radius || values.radius_m));
  }
  return <NearbyPage section="PREFERENCES" tab footer={<>
    <ActionButton label="권한 관리" onPress={() => router.push('/permissions')} />
    <ActionButton label="오프라인 자료·앱 정보" variant="secondary" onPress={() => router.push('/sources')} />
  </>}>
    <Text style={s.caption}>내 설정</Text>
    <Text accessibilityRole="header" style={s.title}>알림과 주행 설정</Text>
    <View style={s.panel}>
      <Text style={s.name}>근처 코스 알림</Text>
      <View style={s.choices}>{radii.map(([radius, label]) => <CatalogOption key={radius} label={label}
        selected={!!values && (values.near_enabled ? values.radius_m : 0) === radius}
        disabled={!values || busy} onPress={() => select(radius)} />)}</View>
      <Text style={s.caption}>{status}</Text>
      {!!values?.near_enabled && <CatalogOption label="현재 위치로 갱신" disabled={busy} onPress={() => void act(refreshRegistration)} />}
    </View>
    <Row label="권한 상태" value={permissions ? permissionSummary(permissions) : '확인 중'} />
    {toggles.map(([key, label]) => <View key={key} style={s.row}>
      <Text style={s.name}>{label}</Text>
      <CatalogOption label={!values ? '확인 중' : values[key] ? '켜짐' : '꺼짐'} disabled={!values || busy}
        selected={!!values?.[key]} accessibilityLabel={`${label}, ${values?.[key] ? '켜짐' : '꺼짐'}`}
        onPress={() => { if (values) void act(() => key === 'trace_enabled' ? writeTracePreference(!values[key]) : writeDisplay(key, !values[key])); }} />
    </View>)}
    {consentToggles.some(([, , available]) => available) && <MonetizationSettings busy={busy} act={act} />}
    {!!message && <Text accessibilityRole="alert" style={s.note}>{message}</Text>}
  </NearbyPage>;
}
