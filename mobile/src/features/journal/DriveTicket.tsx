import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { duration } from '@/features/drive/useDrive';
import { formatDuration, roundDriveTimes } from '@/format/duration';
import type { SessionVehicle } from '@/profile/store';
import type { Journal } from '@/storage/journal';
import type { RoadSession } from '@/storage/sessions';
import { color, font, mosaic, space } from '@/theme';
import { findCourse } from '@/winding/catalog';
import { CourseMap } from '@/winding/CourseMap';
import { s } from '@/winding/WindingPage';
import { driveDate, driveDateTime, observedDistance, sessionDirection } from './JournalSummary';

type SummaryProps = { row: RoadSession; vehicle: SessionVehicle | null };

function Measures({ row, compact = false }: { row: RoadSession; compact?: boolean }) {
  const { moving, unknown } = roundDriveTimes(row);
  const distance = observedDistance(row.distance_m);
  const [value, unit] = distance.visual.split(' ');
  const facts = [
    { label: '관측 거리', spoken: distance.spoken, value, unit },
    { label: '확인된 이동 시간', spoken: formatDuration(moving * 1000), value: duration(moving * 1000) },
  ];
  return <>
    <View style={styles.measures}>
      {facts.map(fact => <View key={fact.label} style={compact ? styles.measure : styles.box}
        accessible accessibilityRole="text" accessibilityLabel={`${fact.label}, ${fact.spoken}`}>
        <Text style={s.caption}>{fact.label}</Text>
        <Text style={[styles.number, compact && styles.smallNumber]}>{fact.value}
          {fact.unit && <Text style={styles.unit}> {fact.unit}</Text>}
        </Text>
      </View>)}
    </View>
    {(unknown > 0 || !row.elapsed_complete) && <Text style={s.caption}>
      {[unknown > 0 && `이동 여부 미확인 ${formatDuration(unknown * 1000)}`,
        !row.elapsed_complete && '시간을 확인할 수 없는 공백 제외'].filter(Boolean).join(' · ')}
    </Text>}
  </>;
}

// This is the catalog geometry. Only JournalTrace draws consented device observations.
function CourseOutline({ row }: { row: RoadSession }) {
  const course = findCourse(row.venue_id);
  return course && course.route.length >= 2 ? <View style={styles.outline}>
    <CourseMap course={course} compact />
    <Text style={styles.legend}>전체 코스</Text>
  </View> : null;
}

export function ResultCard({ row, name, vehicle }: SummaryProps & { name: string }) {
  const direction = sessionDirection(row.direction);
  return <View style={styles.result}>
    <View style={styles.hero}>
      <Image accessible={false} source={mosaic.road} contentFit="cover" style={StyleSheet.absoluteFill} />
      <View style={styles.shade} />
      <Text style={styles.display}>ROAD JOURNAL</Text>
      <Text style={styles.place}>{name}</Text>
    </View>
    <View style={styles.meta}>
      <Text style={s.caption}>{driveDate(row.started_utc_ms)}</Text>
      <Text style={s.caption} accessibilityLabel={direction.spoken}>{direction.visual}</Text>
      <Text style={s.caption}>{vehicle?.name ?? '차량 미지정'}</Text>
    </View>
    <Measures row={row} />
    <CourseOutline row={row} />
  </View>;
}

export function DriveTicket({ row, vehicle }: SummaryProps & { row: Journal }) {
  const visit = row.outcome === 'early' ? '중간 종료' : !row.visitOrdinal ? '드라이브 일지'
    : row.visitOrdinal === 1 ? '첫 일지' : `${row.visitOrdinal}번째 일지`;
  const direction = sessionDirection(row.direction);
  const vehicleName = vehicle?.name ?? '차량 미지정';
  const serial = row.visitOrdinal ? ' / ' + String(row.visitOrdinal).padStart(2, '0') : '';
  return <View style={styles.ticket}>
    <View style={[styles.meta, styles.rule]}>
      <Text style={styles.serial}>JOURNEY{serial}</Text>
      <Text style={s.caption}>{row.outcome === 'early' ? '중간 종료' : '저장된 일지'}</Text>
    </View>
    <Text accessibilityRole="header" style={s.title}
      accessibilityLabel={`${row.courseName}, ${visit}, ${vehicleName}`}>{row.courseName}</Text>
    <View style={styles.meta}>
      <Text style={s.caption}>{driveDateTime(row.started_utc_ms)}</Text>
      <Text style={s.caption} accessibilityLabel={direction.spoken}>{direction.visual}</Text>
    </View>
    <CourseOutline row={row} />
    <View style={[styles.meta, styles.rule]}>
      <Text style={s.caption}>기록 당시 차량</Text>
      <Text style={s.body}>{vehicleName}</Text>
    </View>
    <Measures row={row} compact />
  </View>;
}

const styles = StyleSheet.create({
  result: { gap: space.sm },
  hero: { minHeight: 150, padding: space.lg, justifyContent: 'flex-end', backgroundColor: color.panel },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0, 0, 0, 0.44)' },
  display: { color: color.paper, fontFamily: font.display, fontSize: 43 },
  place: { color: color.paper, fontWeight: '800', fontSize: 23 },
  ticket: { backgroundColor: color.panel, padding: space.lg, borderWidth: 1, borderColor: color.line, gap: space.sm },
  serial: { color: color.mutedText, fontFamily: font.display, fontSize: 22 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  rule: { paddingBottom: space.sm, borderBottomWidth: 1, borderColor: color.line },
  measures: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  measure: { flexGrow: 1, flexBasis: 128, gap: space.xs },
  box: { flexGrow: 1, flexBasis: 138, gap: space.xs, backgroundColor: color.panel,
    borderWidth: 1, borderColor: color.line, padding: space.md },
  number: { color: color.paper, fontFamily: font.display, fontSize: 36, fontVariant: ['tabular-nums'] },
  smallNumber: { fontSize: 29 },
  unit: { fontFamily: 'sans-serif', color: color.paper, fontSize: font.secondary },
  outline: { position: 'relative' },
  legend: { ...s.caption, position: 'absolute', bottom: space.xs, left: space.xs, backgroundColor: color.panel },
});
