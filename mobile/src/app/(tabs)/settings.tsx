import { router, useFocusEffect } from 'expo-router';
import { Fragment, useCallback, useState } from 'react';
import { Switch, Text, TextInput, View } from 'react-native';
import { configureNearby, refreshRegistration } from '@/adapters/geofence';
import { readTrafficKey, writeTrafficKey } from '@/adapters/traffic';
import { permissionSummary } from '@/adapters/proximityPermissions';
import type { Radius } from '@/domain/proximity/regions';
import { NearbyPage, Row, s } from '@/proximity/NearbyPage';
import { usePreferences } from '@/proximity/usePreferences';
import { writeDisplay, type DisplayKey } from '@/storage/proximity';
import { quietHoursOptions, readQuietHours, writeQuietHours, type QuietHours } from '@/storage/quietHours';
import { readRoadAutoCheck, writeRoadAutoCheck } from '@/storage/roadSettings';
import { writeTracePreference } from '@/storage/tracePreference';
import { writeConsent } from '@/telemetry/consent';
import { monetization } from '@/telemetry/flags';
import { useConsent } from '@/telemetry/useConsent';
import { color, font, minTarget, space } from '@/theme';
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

function QuietHoursSetting({ busy, act }: { busy: boolean; act: (work: () => Promise<void>) => Promise<void> }) {
  const [value, setValue] = useState<QuietHours | null>(null);
  const [failed, setFailed] = useState(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    setFailed(false);
    readQuietHours().then(setting => { if (active) setValue(setting); }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, []));
  return <View style={s.panel}>
    <Text accessibilityRole="header" style={s.name}>방해 금지 시간</Text>
    <View style={s.choices}>{quietHoursOptions.map(option => <CatalogOption key={option.value} label={option.label}
      accessibilityLabel={`방해 금지 시간, ${option.label}`} selected={value === option.value}
      disabled={busy || value === null} disabledLabel={option.label} onPress={() => void act(async () => {
        await writeQuietHours(option.value);
        setValue(option.value);
      })} />)}</View>
    {failed && <Text accessibilityRole="alert" style={s.caption}>방해 금지 시간을 읽을 수 없어요.</Text>}
  </View>;
}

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

function RoadWeatherSetting({ busy, act }: { busy: boolean; act: (work: () => Promise<void>) => Promise<void> }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    setFailed(false);
    readRoadAutoCheck().then(value => { if (active) setEnabled(value); }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, []));

  const label = '브리핑을 열 때 날씨 자동 확인';
  const value = enabled ? '켜짐' : '꺼짐';
  return <View style={s.panel}>
    <Text accessibilityRole="header" style={s.name}>도로 정보</Text>
    <View style={s.row}>
      <Text style={[s.name, { flexShrink: 1 }]}>{label}</Text>
      <CatalogOption label={value} disabledLabel={value} accessibilityLabel={`${label}, ${value}`}
        selected={enabled === true} disabled={busy || enabled === null} onPress={() => void act(async () => {
          await writeRoadAutoCheck(!enabled);
          setEnabled(!enabled);
        })} />
    </View>
    <Text style={s.caption}>켜면 와인딩 브리핑을 열 때 코스 진입점 좌표로 날씨를 받아요. 내 위치는 보내지 않아요.</Text>
    {failed && <Text accessibilityRole="alert" style={s.caption}>날씨 자동 확인 설정을 읽을 수 없어요.</Text>}
    <TrafficKeySetting busy={busy} act={act} />
  </View>;
}

/** The user's own ITS open-API key. Kept in SecureStore, never shown back in full. */
function TrafficKeySetting({ busy, act }: { busy: boolean; act: (work: () => Promise<void>) => Promise<void> }) {
  const [saved, setSaved] = useState<boolean | null>(null);
  const [draft, setDraft] = useState('');
  useFocusEffect(useCallback(() => {
    let active = true;
    readTrafficKey().then(key => { if (active) setSaved(!!key); }).catch(() => { if (active) setSaved(false); });
    return () => { active = false; };
  }, []));
  const save = (key: string) => void act(async () => {
    await writeTrafficKey(key);
    setSaved(!!key.trim());
    setDraft('');
  });
  return <View style={{ gap: space.sm, paddingTop: space.sm }}>
    <Text style={s.name}>국가교통정보센터 인증키</Text>
    <Text style={s.caption}>{saved === null ? '확인 중' : saved ? '저장됨 · 브리핑에서 교통 확인을 쓸 수 있어요' : '없음'}</Text>
    <TextInput accessibilityLabel="국가교통정보센터 인증키" value={draft} editable={!busy} secureTextEntry
      autoCapitalize="none" autoCorrect={false} placeholder="오픈 API 인증키" placeholderTextColor={color.mutedText}
      onChangeText={setDraft} style={{ minHeight: minTarget, padding: space.sm, borderWidth: 1, borderColor: color.line,
        backgroundColor: color.panel, color: color.paper, fontSize: font.body }} />
    <View style={s.row}>
      <CatalogOption label="인증키 저장" disabled={busy || !draft.trim()} onPress={() => save(draft)} />
      {saved && <CatalogOption label="인증키 지우기" disabled={busy} onPress={() => save('')} />}
    </View>
    <Text style={s.caption}>교통량은 국가교통정보센터 오픈 API 인증키가 있어야 볼 수 있어요. 키는 이 기기의 보안 저장소에 암호화해 두고, 다른 폰으로 옮기면 다시 넣어야 해요. 교통 확인을 누를 때만 코스 범위와 함께 보내요.</Text>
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
    <CatalogOption label="드라이버 카드 · 내 차량" onPress={() => router.push('/profile')} />
    <View style={s.panel}>
      <Text style={s.name}>근처 코스 알림</Text>
      <View style={s.choices}>{radii.map(([radius, label]) => <CatalogOption key={radius} label={label}
        selected={!!values && (values.near_enabled ? values.radius_m : 0) === radius}
        disabled={!values || busy} onPress={() => select(radius)} />)}</View>
      <Text style={s.caption}>{status}</Text>
      {!!values?.near_enabled && <CatalogOption label="현재 위치로 갱신" disabled={busy} onPress={() => void act(refreshRegistration)} />}
    </View>
    <QuietHoursSetting busy={busy} act={act} />
    <RoadWeatherSetting busy={busy} act={act} />
    <Row label="권한 상태" value={permissions ? permissionSummary(permissions) : '확인 중'} />
    {toggles.map(([key, label]) => <Fragment key={key}>
      <View style={s.row}>
        <Text style={s.name}>{label}</Text>
        <CatalogOption label={!values ? '확인 중' : values[key] ? '켜짐' : '꺼짐'} disabled={!values || busy}
          selected={!!values?.[key]} accessibilityLabel={`${label}, ${values?.[key] ? '켜짐' : '꺼짐'}`}
          onPress={() => { if (values) void act(() => key === 'trace_enabled' ? writeTracePreference(!values[key]) : writeDisplay(key, !values[key])); }} />
      </View>
      {key === 'trace_enabled' && <Text style={s.caption}>켜면 이번 주행의 위치 기록을 이 기기에 저장해요(서버로 보내지 않아요). 일지에서 구간별 속도를 볼 수 있고, 일지마다 지울 수 있어요.</Text>}
    </Fragment>)}
    {consentToggles.some(([, , available]) => available) && <MonetizationSettings busy={busy} act={act} />}
    {!!message && <Text accessibilityRole="alert" style={s.note}>{message}</Text>}
  </NearbyPage>;
}
