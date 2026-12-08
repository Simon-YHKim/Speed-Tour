import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useDriveAction } from '@/features/drive/useDrive';
import { kindLabel, setSessionVehicle, type SessionVehicle, type Vehicle } from '@/profile/store';
import { space } from '@/theme';
import { CatalogOption } from '@/ui/CatalogOption';
import { Choice, s } from '@/winding/WindingPage';

import { JournalFact } from './JournalSummary';

/** The car this journal was driven with. Fixable afterwards, because the main car is only a guess at start. */
export function JournalVehicle({ id, vehicle, garage, refresh }: {
  id: string; vehicle: SessionVehicle | null; garage: readonly Vehicle[]; refresh: () => void;
}) {
  const [open, setOpen] = useState(false);
  const action = useDriveAction();
  if (!vehicle && !garage.length) return null;
  return <View style={styles.section}>
    <JournalFact label="차량" value={vehicle ? `${vehicle.name} · ${kindLabel[vehicle.kind]}` : '기록 없음'} />
    {garage.length > 0 && <CatalogOption label={open ? '차량 선택 닫기' : '차량 바꾸기'} expanded={open}
      onPress={() => setOpen(value => !value)} />}
    {open && <View style={styles.choices} accessibilityRole="radiogroup">
      {garage.map(car => <Choice key={car.id} label={car.name} selected={vehicle?.id === car.id} disabled={action.busy}
        onPress={() => void action.run(async () => {
          await setSessionVehicle(id, car);
          setOpen(false);
          refresh();
        }, '차량을 바꾸지 못했어요. 다시 시도해 주세요.')} />)}
    </View>}
    {!!action.error && <Text accessibilityRole="alert" style={s.caption}>{action.error}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
