import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type KeyboardTypeOptions } from 'react-native';

import { vehicleArt } from '@/art';
import {
  detailNumber, detailRange, detailText, drivetrains, emptyDetails, fuelLabel, fuels, gearboxes, gearboxLabel, hasBattery,
  hasEngine, kindLabel, limits, newVehicleId, vehicleKinds,
  type DetailNumber, type Drivetrain, type Fuel, type Gearbox, type Vehicle, type VehicleDetails, type VehicleKind,
} from '@/profile/store';
import { color, font, minTarget, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Choice, s } from '@/winding/WindingPage';

type NumberDrafts = Record<DetailNumber, string>;
const numberFields: { key: DetailNumber; label: string; unit: string; decimal?: boolean; show?: (fuel: Fuel | null) => boolean }[] = [
  { key: 'year', label: '연식', unit: '년' },
  { key: 'displacementCc', label: '배기량', unit: 'cc', show: hasEngine },
  { key: 'batteryKwh', label: '배터리 용량', unit: 'kWh', show: hasBattery },
  { key: 'powerHp', label: '최고출력', unit: '마력' },
  { key: 'torqueKgfm', label: '최대토크', unit: 'kgf·m', decimal: true },
  { key: 'weightKg', label: '공차중량', unit: 'kg' },
];

const toDrafts = (details: VehicleDetails): NumberDrafts => Object.fromEntries(
  numberFields.map(({ key }) => [key, details[key] === null ? '' : String(details[key])])) as NumberDrafts;

/** Adds or edits one garage car. The basics come first; the spec sheet opens on request so a quick entry stays quick. */
export function VehicleForm({ initial, busy, onSave, onCancel }: {
  initial?: Vehicle; busy: boolean; onSave: (vehicle: Vehicle) => void; onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [kind, setKind] = useState<VehicleKind>(initial?.kind ?? 'hatchback');
  const [drive, setDrive] = useState<Drivetrain | null>(initial?.drive ?? null);
  const [gearbox, setGearbox] = useState<Gearbox | null>(initial?.gearbox ?? null);
  const [fuel, setFuel] = useState<Fuel | null>(initial?.fuel ?? null);
  const details = initial?.details ?? emptyDetails();
  const [texts, setTexts] = useState({ maker: details.maker, model: details.model, tires: details.tires, note: details.note });
  const [numbers, setNumbers] = useState<NumberDrafts>(() => toDrafts(details));
  const [open, setOpen] = useState(numberFields.some(f => details[f.key] !== null) || Object.values(texts).some(Boolean));
  const clean = name.trim();
  const visible = numberFields.filter(f => !f.show || f.show(fuel));
  const invalid = visible.filter(f => numbers[f.key].trim() && detailNumber(f.key, numbers[f.key]) === null);

  function save() {
    const parsed = Object.fromEntries(visible.map(f => [f.key, detailNumber(f.key, numbers[f.key])]));
    onSave({
      id: initial?.id ?? newVehicleId(), name: clean, kind, drive: kind === 'motorcycle' ? null : drive, gearbox, fuel,
      details: { ...emptyDetails(), ...texts, ...parsed },
    });
  }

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
    <Text style={s.caption}>연료</Text>
    <View style={styles.choices} accessibilityRole="radiogroup">
      {fuels.map(value => <Choice key={value} label={fuelLabel[value]} selected={fuel === value} onPress={() => setFuel(value)} />)}
      <Choice label="모름" selected={fuel === null} onPress={() => setFuel(null)} />
    </View>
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

    <Pressable accessibilityRole="button" accessibilityLabel="세부 제원" accessibilityState={{ expanded: open }}
      onPress={() => setOpen(!open)} style={styles.toggle}>
      <Text style={s.name}>세부 제원</Text>
      <Text style={s.caption}>{open ? '접기' : '제조사, 출력, 무게, 타이어 등 · 모두 선택'}</Text>
    </Pressable>
    {open && <View style={styles.details}>
      <Field label="제조사" value={texts.maker} max={detailText.maker} placeholder="예: 현대" busy={busy}
        onChange={maker => setTexts({ ...texts, maker })} />
      <Field label="모델" value={texts.model} max={detailText.model} placeholder="예: 아반떼 N" busy={busy}
        onChange={model => setTexts({ ...texts, model })} />
      <View style={styles.grid}>
        {visible.map(f => {
          const [min, max] = detailRange[f.key];
          const wrong = invalid.includes(f);
          return <View key={f.key} style={styles.cell}>
            <Field label={`${f.label} (${f.unit})`} value={numbers[f.key]} max={8} busy={busy}
              keyboardType={f.decimal ? 'decimal-pad' : 'number-pad'}
              onChange={value => setNumbers({ ...numbers, [f.key]: value })} />
            {wrong && <Text accessibilityRole="alert" style={styles.wrong}>{`${min}~${max} 사이로 넣어 주세요.`}</Text>}
          </View>;
        })}
      </View>
      <Field label="타이어" value={texts.tires} max={detailText.tires} placeholder="예: 245/35R19" busy={busy}
        onChange={tires => setTexts({ ...texts, tires })} />
      <Field label="튜닝·특징 메모" value={texts.note} max={detailText.note} placeholder="예: 서스펜션 교체, 브레이크 패드" busy={busy}
        multiline onChange={note => setTexts({ ...texts, note })} />
    </View>}

    {!clean && <Text style={s.caption}>차량 이름을 넣으면 저장할 수 있어요.</Text>}
    <View style={styles.actions}>
      <ActionButton label="취소" variant="secondary" forward={false} disabled={busy} onPress={onCancel} />
      <ActionButton label="차량 저장" variant="primary" forward={false} disabled={busy || !clean || invalid.length > 0}
        onPress={save} />
    </View>
  </View>;
}

function Field({ label, value, max, placeholder, busy, multiline, keyboardType, onChange }: {
  label: string; value: string; max: number; placeholder?: string; busy: boolean; multiline?: boolean;
  keyboardType?: KeyboardTypeOptions; onChange: (value: string) => void;
}) {
  return <View style={styles.field}>
    <Text style={s.caption}>{label}</Text>
    <TextInput accessibilityLabel={label} value={value} maxLength={max} editable={!busy} placeholder={placeholder}
      placeholderTextColor={color.mutedText} keyboardType={keyboardType} multiline={multiline}
      style={[styles.input, multiline && styles.multiline]} onChangeText={onChange} />
  </View>;
}

const styles = StyleSheet.create({
  form: { ...s.panel, gap: space.sm, borderColor: color.shared },
  input: { minHeight: minTarget, padding: space.sm, borderWidth: 1, borderColor: color.line, backgroundColor: color.panel,
    color: color.paper, fontSize: font.body },
  multiline: { minHeight: minTarget * 2, textAlignVertical: 'top' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  preview: { width: '100%', height: 110 },
  toggle: { minHeight: minTarget, justifyContent: 'center', gap: 2, paddingVertical: space.sm,
    borderTopWidth: 1, borderTopColor: color.line },
  details: { gap: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  cell: { flexGrow: 1, flexBasis: 140, gap: 2 },
  field: { gap: 2 },
  wrong: { color: color.paper, fontSize: font.secondary },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
