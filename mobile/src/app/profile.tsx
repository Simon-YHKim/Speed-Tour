import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { vehicleArt } from '@/art';
import { useDriveAction } from '@/features/drive/useDrive';
import { ConfirmDeletion } from '@/features/journal/ConfirmDeletion';
import { JournalLoadError } from '@/features/journal/JournalPage';
import { useJournalQuery } from '@/features/journal/useJournalQuery';
import { formatDuration } from '@/format/duration';
import { DriverPortrait, portraitLabel, usePortrait } from '@/profile/DriverPortrait';
import { GarageBanner } from '@/profile/GarageBanner';
import { driverStats } from '@/profile/stats';
import {
  limits, primaryVehicle, readProfile, readSessionVehicle, updateProfile, vehicleDetailLine, vehicleSpec, type Profile, type Vehicle,
} from '@/profile/store';
import { VehicleForm } from '@/profile/VehicleForm';
import { listJournals } from '@/storage/journal';
import { color, font, minTarget, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Screen } from '@/ui/Screen';
import { formatDistance, isBrowseOnly, listCourses } from '@/winding/catalog';
import { s } from '@/winding/WindingPage';

async function loadCard() {
  const [profile, journals] = await Promise.all([readProfile(), listJournals()]);
  const eligible = listCourses(null).flatMap(({ course }) => isBrowseOnly(course) ? [] : [course.id]);
  const perVehicle = new Map<string, number>();
  for (const journal of journals) {
    const vehicle = await readSessionVehicle(journal.session_id).catch(() => null);
    if (vehicle?.id) perVehicle.set(vehicle.id, (perVehicle.get(vehicle.id) ?? 0) + 1);
  }
  return { profile, stats: driverStats(journals, eligible), perVehicle };
}

export default function DriverCardScreen() {
  const insets = useSafeAreaInsets();
  const { snapshot, reload } = useJournalQuery(loadCard);
  const data = snapshot.status === 'ready' ? snapshot.data : null;
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const action = useDriveAction();
  // Edits show the saved card at once instead of reloading the screen, so the scroll position stays put.
  const [saved, setSaved] = useState<Profile | null>(null);
  const profile = saved ?? data?.profile ?? null;
  const save = (change: (current: Profile) => Profile, done?: () => void) => void action.run(async () => {
    setSaved(await updateProfile(change));
    done?.();
  }, '저장하지 못했어요. 다시 시도해 주세요.');

  return <Screen title="드라이버 카드" onBack={() => router.canGoBack() ? router.back() : router.navigate('/records')}>
    <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: Math.max(space.lg, insets.bottom) }]}
      keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag">
      <View style={styles.content}>
        {snapshot.status === 'loading' && <Text style={s.body}>드라이버 카드를 여는 중…</Text>}
        {snapshot.status === 'error' && <JournalLoadError reload={reload} />}
        {data && profile && <>
          <PortraitLink />
          <DriverCard profile={profile} stats={data.stats} />
          <NicknameEditor key={profile.nickname} profile={profile} busy={action.busy}
            onSave={nickname => save(p => ({ ...p, nickname }), Keyboard.dismiss)} />
          <Text accessibilityRole="header" style={s.title}>내 차량</Text>
          <Text style={s.caption}>{profile.vehicles.length === 0 ?
            '차량 없이도 일지를 남길 수 있어요.' : '주 차량을 바꾸면 다음 일지부터 적용돼요.'}</Text>
          {profile.vehicles.map(vehicle => editing === vehicle.id
            ? <VehicleForm key={vehicle.id} initial={vehicle} busy={action.busy} onCancel={() => setEditing(null)}
                onSave={next => save(p => ({ ...p, vehicles: p.vehicles.map(v => v.id === next.id ? next : v) }),
                  () => setEditing(null))} />
            : <VehicleRow key={vehicle.id} vehicle={vehicle} primary={vehicle.id === profile.primaryId}
                journals={data.perVehicle.get(vehicle.id) ?? 0} busy={action.busy}
                onPrimary={() => save(p => ({ ...p, primaryId: vehicle.id }))}
                onEdit={() => setEditing(vehicle.id)}
                onRemove={async () => {
                  setSaved(await updateProfile(p => {
                    const vehicles = p.vehicles.filter(v => v.id !== vehicle.id);
                    return { ...p, vehicles, primaryId: p.primaryId === vehicle.id ? vehicles[0]?.id ?? null : p.primaryId };
                  }));
                }} />)}
          {editing === 'new'
            ? <VehicleForm busy={action.busy} onCancel={() => setEditing(null)}
                onSave={vehicle => save(p => ({ ...p, vehicles: [...p.vehicles, vehicle],
                  primaryId: p.primaryId ?? vehicle.id }), () => setEditing(null))} />
            : profile.vehicles.length < limits.vehicles &&
              <ActionButton label="차량 추가" disabled={action.busy || editing !== null}
                onPress={() => setEditing('new')} />}
          {!!action.error && <Text accessibilityRole="alert" style={s.caption}>{action.error}</Text>}
          <Text style={s.caption}>이름과 차량은 이 기기와 기기 백업에만 저장돼요.</Text>
          <ActionButton label="기록함" variant="secondary" onPress={() => router.navigate('/records')} />
        </>}
      </View>
    </ScrollView>
  </Screen>;
}

function DriverCard({ profile, stats }: { profile: Profile; stats: ReturnType<typeof driverStats> }) {
  const vehicle = primaryVehicle(profile);
  const name = profile.nickname || '이름 없는 드라이버';
  const distance = formatDistance(stats.distanceM / 1000);
  const time = formatDuration(stats.elapsedMs);
  const facts = [
    { label: '일지', value: `${stats.journals}개` },
    { label: '고갯길', value: `${stats.courses}/${stats.eligible}곳` },
    { label: '관측 거리', value: distance },
    { label: '주행 시간', value: stats.elapsedMs > 0 ? time : '—' },
  ];
  const summary = [`드라이버 카드, ${name}`, vehicle ? `주 차량 ${vehicle.name}, ${vehicleSpec(vehicle)}` : '등록한 차량 없음',
    ...facts.map(f => `${f.label} ${f.value}`)].join(', ');
  return <View style={styles.card} accessible accessibilityRole="summary" accessibilityLabel={summary}>
    <GarageBanner profile={profile} />
    <View style={styles.facts}>
      {facts.map(fact => <View key={fact.label} style={styles.fact}>
        <Text style={s.caption}>{fact.label}</Text>
        <Text style={styles.factValue}>{fact.value}</Text>
      </View>)}
    </View>
  </View>;
}

function PortraitLink() {
  const portrait = usePortrait();
  const kind = portraitLabel(portrait);
  return <Pressable accessibilityRole="link" accessibilityLabel={`초상화, ${kind}, 바꾸기`} onPress={() => router.push('/portrait')}
    style={({ pressed }) => [styles.portrait, pressed && { opacity: 0.8 }]}>
    <DriverPortrait portrait={portrait} size={72} />
    <View style={styles.portraitText}>
      <Text style={s.name}>초상화</Text>
      <Text style={s.caption}>{kind === '없음' ? '사진을 고르거나 아바타를 만들어요' : `${kind} · 바꾸기`}</Text>
    </View>
    <Text style={styles.chevron} accessible={false}>›</Text>
  </Pressable>;
}

function NicknameEditor({ profile, busy, onSave }: { profile: Profile; busy: boolean; onSave: (nickname: string) => void }) {
  const [draft, setDraft] = useState(profile.nickname);
  const clean = draft.trim();
  return <View style={styles.editor}>
    <Text style={s.name}>드라이버 이름</Text>
    <TextInput accessibilityLabel="드라이버 이름" value={draft} maxLength={limits.nickname} editable={!busy}
      placeholder="카드에 표시할 이름" placeholderTextColor={color.mutedText} style={styles.input}
      onChangeText={setDraft} returnKeyType="done" onSubmitEditing={() => { if (clean !== profile.nickname) onSave(clean); }} />
    <ActionButton label="이름 저장" variant="secondary" forward={false} disabled={busy || clean === profile.nickname}
      onPress={() => onSave(clean)} />
  </View>;
}

function VehicleRow({ vehicle, primary, journals, busy, onPrimary, onEdit, onRemove }: {
  vehicle: Vehicle; primary: boolean; journals: number; busy: boolean;
  onPrimary: () => void; onEdit: () => void; onRemove: () => Promise<void>;
}) {
  return <View style={styles.vehicle}>
    <View style={styles.vehicleHead} accessible accessibilityRole="text"
      accessibilityLabel={[vehicle.name, vehicleSpec(vehicle), vehicleDetailLine(vehicle), primary && '주 차량', `일지 ${journals}개`]
        .filter(Boolean).join(', ')}>
      <Image source={vehicleArt[vehicle.kind]} style={styles.thumb} contentFit="contain" accessible={false} />
      <View style={styles.vehicleText}>
        <Text style={s.name}>{vehicle.name}</Text>
        <Text style={s.caption}>{vehicleSpec(vehicle)}</Text>
        {!!vehicleDetailLine(vehicle) && <Text style={s.caption}>{vehicleDetailLine(vehicle)}</Text>}
        <Text style={s.caption}>일지 {journals}개</Text>
        {primary && <Text style={s.accent}>주 차량</Text>}
      </View>
    </View>
    <View style={styles.actions}>
      {!primary && <ActionButton label="주 차량으로" variant="secondary" forward={false} disabled={busy} onPress={onPrimary} />}
      <ActionButton label="편집" variant="secondary" forward={false} disabled={busy} onPress={onEdit} />
    </View>
    <ConfirmDeletion target="차량" message="차고에서 이 차량을 지웁니다. 이미 남긴 일지의 차량 이름은 그대로 남아요." remove={onRemove} />
  </View>;
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: space.lg },
  content: { marginHorizontal: space.md, marginTop: space.lg, gap: space.lg },
  card: { gap: space.sm },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  fact: { flexGrow: 1, flexBasis: 130, gap: space.xs, padding: space.md, backgroundColor: color.panel,
    borderWidth: 1, borderColor: color.line },
  factValue: { color: color.paper, fontSize: font.body, fontWeight: '700', fontVariant: ['tabular-nums'] },
  portrait: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, backgroundColor: color.panel,
    borderWidth: 1, borderColor: color.line },
  portraitText: { flex: 1, gap: space.xs },
  chevron: { color: color.mutedText, fontSize: 24, paddingHorizontal: space.sm },
  editor: { gap: space.sm },
  input: { minHeight: minTarget, padding: space.sm, borderWidth: 1, borderColor: color.line, backgroundColor: color.panel,
    color: color.paper, fontSize: font.body },
  vehicle: { ...s.panel, gap: space.sm },
  vehicleHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  thumb: { width: 112, height: 64 },
  vehicleText: { flex: 1, gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
