import { Image } from 'expo-image';
import { useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { vehicleArt } from '@/art';
import { useDriveAction } from '@/features/drive/useDrive';
import { ConfirmDeletion } from '@/features/journal/ConfirmDeletion';
import { JournalLoadError } from '@/features/journal/JournalPage';
import { useJournalQuery } from '@/features/journal/useJournalQuery';
import { formatDuration } from '@/format/duration';
import { driverStats } from '@/profile/stats';
import {
  drivetrains, gearboxes, gearboxLabel, kindLabel, limits, newVehicleId, primaryVehicle, readProfile, readSessionVehicle,
  updateProfile, vehicleKinds, vehicleSpec, type Drivetrain, type Gearbox, type Profile, type Vehicle, type VehicleKind,
} from '@/profile/store';
import { listJournals } from '@/storage/journal';
import { color, font, minTarget, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Screen, SectionTitle } from '@/ui/Screen';
import { formatDistance, isBrowseOnly, listCourses } from '@/winding/catalog';
import { Choice, s } from '@/winding/WindingPage';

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

/** G-series "DRIVER CARD": the kit's top-rail label made into a real card, after arcade racer IC cards and garage menus. */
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

  return <Screen>
    <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: Math.max(space.lg, insets.bottom) }]}
      keyboardShouldPersistTaps="handled">
      <SectionTitle>DRIVER CARD</SectionTitle>
      <View style={styles.content}>
        {snapshot.status === 'loading' && <Text style={s.body}>드라이버 카드를 여는 중…</Text>}
        {snapshot.status === 'error' && <JournalLoadError reload={reload} />}
        {data && profile && <>
          <DriverCard profile={profile} stats={data.stats} />
          <NicknameEditor key={profile.nickname} profile={profile} busy={action.busy}
            onSave={nickname => save(p => ({ ...p, nickname }), Keyboard.dismiss)} />
          <Text accessibilityRole="header" style={s.title}>내 차고</Text>
          {profile.vehicles.length === 0 && editing !== 'new' &&
            <Text style={s.body}>차를 등록하면 일지를 시작할 때 주 차량이 그 일지에 함께 기록돼요.</Text>}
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
              <ActionButton label="차량 추가" variant="secondary" disabled={action.busy || editing !== null}
                onPress={() => setEditing('new')} />}
          {!!action.error && <Text accessibilityRole="alert" style={s.caption}>{action.error}</Text>}
          <Text style={s.caption}>드라이버 카드는 이 기기(와 기기 백업)에만 저장돼요. 속도 기록이나 순위는 싣지 않아요.</Text>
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
    <View style={styles.cardHead}>
      <View style={styles.cardName}>
        <Text style={styles.eyebrow}>DRIVER</Text>
        <Text style={styles.name} numberOfLines={1}>{name}</Text>
        <Text style={s.caption}>{vehicle ? `${vehicle.name} · ${vehicleSpec(vehicle)}` : '등록한 차량 없음'}</Text>
      </View>
    </View>
    {vehicle && <Image source={vehicleArt[vehicle.kind]} style={styles.cardArt} contentFit="contain" accessible={false} />}
    <View style={styles.facts}>
      {facts.map(fact => <View key={fact.label} style={styles.fact}>
        <Text style={s.caption}>{fact.label}</Text>
        <Text style={styles.factValue}>{fact.value}</Text>
      </View>)}
    </View>
  </View>;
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
      accessibilityLabel={`${vehicle.name}, ${vehicleSpec(vehicle)}${primary ? ', 주 차량' : ''}, 일지 ${journals}개`}>
      <Image source={vehicleArt[vehicle.kind]} style={styles.thumb} contentFit="contain" accessible={false} />
      <View style={styles.vehicleText}>
        <Text style={s.name}>{vehicle.name}</Text>
        <Text style={s.caption}>{vehicleSpec(vehicle)}</Text>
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

function VehicleForm({ initial, busy, onSave, onCancel }: {
  initial?: Vehicle; busy: boolean; onSave: (vehicle: Vehicle) => void; onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [kind, setKind] = useState<VehicleKind>(initial?.kind ?? 'hatchback');
  const [drive, setDrive] = useState<Drivetrain | null>(initial?.drive ?? null);
  const [gearbox, setGearbox] = useState<Gearbox | null>(initial?.gearbox ?? null);
  const clean = name.trim();
  return <View style={styles.form}>
    <Text accessibilityRole="header" style={s.name}>{initial ? '차량 편집' : '차량 추가'}</Text>
    <TextInput accessibilityLabel="차량 이름, 필수" value={name} maxLength={limits.vehicleName} editable={!busy}
      placeholder="예: 주말용 해치백" placeholderTextColor={color.mutedText} style={styles.input} onChangeText={setName} />
    <Text style={s.caption}>차종</Text>
    <View style={styles.choices} accessibilityRole="radiogroup">
      {vehicleKinds.map(value => <Choice key={value} label={kindLabel[value]} selected={kind === value}
        onPress={() => setKind(value)} />)}
    </View>
    <Image source={vehicleArt[kind]} style={styles.preview} contentFit="contain" accessible={false} />
    {kind !== 'motorcycle' && <>
      <Text style={s.caption}>구동 방식</Text>
      <View style={styles.choices} accessibilityRole="radiogroup">
        {drivetrains.map(value => <Choice key={value} label={value} selected={drive === value} onPress={() => setDrive(value)} />)}
        <Choice label="모름" selected={drive === null} onPress={() => setDrive(null)} />
      </View>
    </>}
    <Text style={s.caption}>변속기</Text>
    <View style={styles.choices} accessibilityRole="radiogroup">
      {gearboxes.map(value => <Choice key={value} label={gearboxLabel[value]} selected={gearbox === value}
        onPress={() => setGearbox(value)} />)}
      <Choice label="모름" selected={gearbox === null} onPress={() => setGearbox(null)} />
    </View>
    {!clean && <Text style={s.caption}>차량 이름을 넣으면 저장할 수 있어요.</Text>}
    <View style={styles.actions}>
      <ActionButton label="취소" variant="secondary" forward={false} disabled={busy} onPress={onCancel} />
      <ActionButton label="차량 저장" variant="primary" forward={false} disabled={busy || !clean}
        onPress={() => onSave({ id: initial?.id ?? newVehicleId(), name: clean, kind,
          drive: kind === 'motorcycle' ? null : drive, gearbox })} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: space.lg },
  content: { marginHorizontal: space.lg, marginTop: space.lg, gap: space.md },
  card: { gap: space.sm, padding: space.lg, backgroundColor: color.panel, borderWidth: 2, borderColor: color.shared },
  cardHead: { flexDirection: 'row', gap: space.md },
  cardName: { flex: 1, gap: space.xs },
  eyebrow: { color: color.shared, fontFamily: font.display, fontSize: font.secondary, letterSpacing: 2 },
  name: { color: color.paper, fontSize: font.title, fontWeight: '800' },
  cardArt: { width: '100%', height: 150 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  fact: { flexGrow: 1, minWidth: 120, gap: space.xs, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: color.line },
  factValue: { color: color.paper, fontSize: font.body, fontWeight: '700', fontVariant: ['tabular-nums'] },
  editor: { gap: space.sm },
  input: { minHeight: minTarget, padding: space.sm, borderWidth: 1, borderColor: color.line, backgroundColor: color.panel,
    color: color.paper, fontSize: font.body },
  vehicle: { ...s.panel, gap: space.sm },
  vehicleHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  thumb: { width: 112, height: 64 },
  vehicleText: { flex: 1, gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  form: { ...s.panel, gap: space.sm, borderColor: color.shared },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  preview: { width: '100%', height: 110 },
});
