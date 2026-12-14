import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { passArt, vehicleArt } from '@/art';
import { passLight } from '@/domain/sun/copy';
import { sunState } from '@/domain/sun';
import type { SessionVehicle } from '@/profile/store';
import type { Journal } from '@/storage/journal';
import { color, font, space } from '@/theme';
import { findCourse } from '@/winding/catalog';
import { driveDateTime, sessionDirection } from './JournalSummary';

export function DriveTicket({ row, vehicle }: { row: Journal; vehicle: SessionVehicle | null }) {
  const course = findCourse(row.venue_id);
  const light = !vehicle && course?.entry ? passLight(sunState(course.entry, row.started_utc_ms).phase) : 'day';
  const visit = row.outcome === 'early' ? '중간 종료' : !row.visitOrdinal ? '드라이브 일지'
    : row.visitOrdinal === 1 ? '첫 일지' : `${row.visitOrdinal}번째 일지`;
  const direction = sessionDirection(row.direction);
  return <View style={styles.ticket}>
    <View style={styles.picture} accessible accessibilityRole="image"
      accessibilityLabel={`${row.courseName}, ${visit}, ${vehicle?.name ?? '차량 미지정'}`}>
      <Image accessible={false} source={vehicle ? vehicleArt[vehicle.kind] : passArt[light]}
        contentFit={vehicle ? 'contain' : 'cover'} style={vehicle ? styles.car : StyleSheet.absoluteFill} />
      <Text style={styles.stamp}>{visit}</Text>
    </View>
    <View style={styles.body}>
      <Text style={styles.meta}>{driveDateTime(row.started_utc_ms)}</Text>
      <Text accessibilityRole="header" style={styles.name}>{row.courseName}</Text>
      <Text style={styles.meta}>{[course?.region, vehicle?.name].filter(Boolean).join(' · ')}</Text>
    </View>
    <View style={styles.stub}>
      <Text style={styles.serial}>{course?.id ?? 'ROAD'} / SPEED TOUR</Text>
      <Text style={styles.serial} accessibilityLabel={direction.spoken}>{direction.visual}</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  ticket: { backgroundColor: color.paper, overflow: 'hidden' },
  picture: { height: 178, backgroundColor: color.panel },
  car: { flex: 1, marginHorizontal: space.md, marginTop: space.xl, marginBottom: space.sm },
  stamp: { position: 'absolute', left: space.md, top: space.md, paddingVertical: space.xs, paddingHorizontal: space.sm,
    fontSize: font.secondary, fontWeight: '800', backgroundColor: color.shared, color: color.ink },
  body: { padding: space.lg, gap: space.xs },
  name: { fontSize: font.title, fontWeight: '800', color: color.ink },
  meta: { fontSize: font.secondary, color: color.panel, fontWeight: '600' },
  stub: { borderTopWidth: 1, borderStyle: 'dashed', borderColor: color.disabled, padding: space.md,
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  serial: { color: color.ink, fontSize: font.body, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
