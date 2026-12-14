import { Image } from 'expo-image';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { gpsStatus, onForegroundChange } from '@/adapters/location';
import { JournalFact, UnknownTimeNote } from '@/features/journal/JournalSummary';
import { formatDuration } from '@/format/duration';
import { getActiveSession } from '@/storage/sessions';
import { color, font, mosaic, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { formatDistance } from '@/winding/catalog';
import { Fact, s, WindingPage } from '@/winding/WindingPage';
import { drive } from './controller';
import { HudMap } from './HudMap';
import { duration, followResume, saveFailed, useDrive, useDriveAction } from './useDrive';

const spokenDuration = (ms: number) => formatDuration(Math.floor(ms / 1000) * 1000);
const dateTime = (ms: number | null) => ms === null ? '확인 불가' : new Date(ms).toLocaleString('ko-KR', { hour12: false });

/** Read the actual permission and provider status without starting a new watch during a pause. */
function useGpsStatus() {
  const [gps, setGps] = useState<Awaited<ReturnType<typeof gpsStatus>> | null>();
  useFocusEffect(useCallback(() => {
    let generation = 0;
    function refresh(foreground: boolean) {
      const run = ++generation;
      setGps(undefined);
      if (!foreground) return;
      gpsStatus().then(status => { if (run === generation) setGps(status); })
        .catch(() => { if (run === generation) setGps(null); });
    }
    refresh(true);
    const listener = onForegroundChange(refresh);
    return () => { generation++; listener.remove(); };
  }, []));
  return gps;
}

export function PausedJournal({ recovery = false }: { recovery?: boolean }) {
  const state = useDrive();
  const action = useDriveAction();
  const gps = useGpsStatus();
  const { width, height } = useWindowDimensions();
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [checked, setChecked] = useState(false);
  const [failure, setFailure] = useState(false);
  const { row, metrics: m, course, pendingEndedAt } = state;
  const id = row?.session_id;
  const vehicle = state.vehicleName;
  useEffect(() => {
    let active = true;
    getActiveSession().then(async session => {
      if (!active) return;
      if (session?.mode === 'circuit') {
        router.replace('/circuit/records');
        return;
      }
      const phase = await drive.enter();
      if (!active) return;
      if (phase === 'live') router.replace('/drive');
      setLoadError('');
      setChecked(true);
    }).catch(() => { if (active) setLoadError('저장된 일지를 읽을 수 없어요.'); });
    return () => { active = false; };
  }, [attempt]);

  if (!recovery && state.phase === 'recovery') return <Redirect href="/recovery" />;
  const open = checked && (state.phase === 'rest' || state.phase === 'recovery') && row?.status === 'active';
  const enabled = open && !action.busy;
  const failed = open && pendingEndedAt !== null && (failure || (!recovery && !action.busy));
  const gpsReady = !!gps?.enabled && gps.granted;
  const gpsCopy = gps === undefined ? '확인 중' : !gps ? '확인 불가' :
    `위치 권한 ${gps.granted ? '허용' : '없음'} · GPS ${gps.enabled ? '켜짐' : '꺼짐'}`;
  const direction = row?.direction === 'BA' ? 'B → A' : 'A → B';
  const name = course?.name ?? '와인딩 일지';
  const title = recovery ? '중단된 기록' : '정차';
  const wide = width > height;
  function discard() {
    Alert.alert('이 일지를 폐기할까요?', '이 일지와 함께 저장된 궤적을 기기에서 삭제합니다.', [
      { text: '취소', style: 'cancel' }, { text: '폐기', style: 'destructive', onPress: () => void action.run(async () => {
        if (drive.getSnapshot().row?.session_id !== id) throw new Error('session changed');
        await drive.discard(); router.replace('/explore');
      }, '폐기하지 못했어요.') },
    ]);
  }
  function resume() {
    void action.run(async () => {
      const status = await gpsStatus();
      if (!status.granted || !status.enabled || drive.getSnapshot().row?.session_id !== id) throw new Error('resume unavailable');
      followResume(await drive.resume());
    }, '재개하지 못했어요. 위치 권한과 GPS를 확인해 주세요.');
  }
  function finish() {
    void action.run(async () => {
      try {
        if (drive.getSnapshot().row?.session_id !== id) throw new Error('session changed');
        const sessionId = await drive.finish();
        router.replace({ pathname: '/drive/result/[sessionId]', params: { sessionId } });
      } catch (error) {
        setFailure(true);
        throw error;
      }
    }, saveFailed);
  }

  if (!open || !row || !m) return <WindingPage title={title} footer={loadError
    ? <ActionButton label="다시 열기" onPress={() => setAttempt(n => n + 1)} />
    : <ActionButton label="탐색으로" onPress={() => router.replace('/explore')} />}>
    <Text style={s.body} accessibilityRole="alert">{loadError || (checked && !action.busy ? '열린 일지가 없어요.' : '일지를 확인하는 중…')}</Text>
  </WindingPage>;

  const paused = state.phase === 'rest';
  const confirmed = m.totals.movingMs + m.totals.stoppedMs;
  const footer = <View style={[styles.footer, wide && { flexDirection: 'row' }]}>
    <View style={[s.row, wide && { flex: 1 }]}>
      {failed ? <ActionButton label="다시 저장" disabled={!enabled} onPress={finish} /> :
        <ActionButton label="이어서 기록" disabled={!enabled || !gpsReady} onPress={resume} />}
    </View>
    <View style={[s.row, wide && { flex: 1 }]}>
      {failed ? <ActionButton label="진행 중 기록 복구" variant="secondary" disabled={!enabled}
        onPress={() => recovery ? setFailure(false) : router.replace('/recovery')} /> :
        <ActionButton label={pendingEndedAt === null ? '여기까지 저장' : '다시 저장'} variant="secondary" disabled={!enabled} onPress={finish} />}
    </View>
  </View>;
  return <WindingPage key={failed ? 'failed' : title} title={failed ? '저장 실패' : title} footer={footer}>
    {failed ? <>
      <Text accessibilityRole="alert" style={s.title}>{saveFailed}</Text>
      <View style={styles.hero}>
        <Image source={mosaic.road} style={StyleSheet.absoluteFill} accessible={false} contentFit="cover" />
        <View style={styles.shade}>
          <Text style={s.eyebrow}>ROAD JOURNAL</Text>
          <Text style={s.name}>{name} · {direction}{vehicle ? ' · ' + vehicle : ''}</Text>
        </View>
      </View>
      <View style={s.panel}>
        <Text style={s.body}>다시 저장해도 일지는 하나로 남아요.</Text>
        <Fact label="처음 종료한 시각" value={dateTime(pendingEndedAt)} />
        <Fact label="마지막 저장 시각" value={dateTime(state.savedUtc)} />
      </View>
    </> : <>
      <Text style={s.eyebrow}>{recovery ? 'RECOVER YOUR JOURNEY' : 'PAUSE / YOUR JOURNEY'}</Text>
      <Text accessibilityRole="header" style={s.title}>{recovery ? '남아 있는 일지를 확인하세요' : '잠시 쉬는 중'}</Text>
      <Text style={s.accent}>{recovery ? '복구 가능한 기록' : '일시정지'}</Text>
      <Text style={s.body}>{name} · {direction}{vehicle ? ' · ' + vehicle : ''}</Text>
      {recovery && <View style={s.panel}>
        <Fact label="마지막 저장 시각" value={dateTime(state.savedUtc)} />
        {!paused && <Fact label="저장 후 공백 · 기기 시각 기준" value={state.gapMs === null ? '길이 확인 불가' : duration(state.gapMs)} />}
        <Fact label="위치 상태" value={gpsCopy} />
        {!paused && <Text style={s.caption}>재실행 사이의 공백은 제외해요. 이어서 기록하면 새 구간으로 시작해요.</Text>}
      </View>}
      {!gpsReady && <Text style={s.accent}>이어서 기록하려면 위치 권한과 GPS를 확인해 주세요.</Text>}
    </>}
    {course && <HudMap course={course} height={132} reverse={row.direction === 'BA'} position={null}
      covered={paused ? m.covered : undefined} muted={!paused} />}
    <View style={s.panel} accessible accessibilityRole="text" accessibilityLabel={`확인된 시간, ${spokenDuration(confirmed)}`}>
      <Text style={s.caption}>확인된 시간</Text>
      <Text style={styles.time}>{duration(confirmed)}</Text>
    </View>
    <View>
      <JournalFact label="관측 거리" value={formatDistance(m.distanceM / 1000)} />
      <JournalFact label="이동" value={duration(m.totals.movingMs)} spoken={spokenDuration(m.totals.movingMs)} />
      <JournalFact label="정차·휴식" value={duration(m.totals.stoppedMs)} spoken={spokenDuration(m.totals.stoppedMs)} />
      <JournalFact label="미확인" value={duration(m.totals.unknownMs)} spoken={spokenDuration(m.totals.unknownMs)} />
    </View>
    <UnknownTimeNote />
    {!failed && <>
      {!recovery && <Fact label="위치 상태" value={gpsCopy} />}
      <View style={s.row}>
        <ActionButton label={recovery ? '권한 확인' : '위치·권한 확인'} variant="secondary"
          disabled={action.busy} onPress={() => router.push('/permissions')} />
        {recovery && <ActionButton label="기록 폐기…" variant="secondary" disabled={!enabled} onPress={discard} />}
      </View>
      {!!(action.error || state.notice) && <Text style={s.caption} accessibilityRole="alert">
        {action.error === saveFailed && pendingEndedAt === null ? '저장 상태가 달라졌어요. 남아 있는 일지를 확인하세요.' :
          action.error === saveFailed ? state.notice : action.error || state.notice}
      </Text>}
    </>}
  </WindingPage>;
}

const styles = StyleSheet.create({
  footer: { flex: 1, gap: space.md },
  hero: { minHeight: 150, justifyContent: 'flex-end' },
  shade: { backgroundColor: color.ink + 'AA', padding: space.md },
  time: { fontFamily: font.display, fontSize: 56, color: color.paper },
});
