import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { gpsStatus, onForegroundChange } from '@/adapters/location';
import { getActiveSession } from '@/storage/sessions';
import { drive } from '@/features/drive/controller';
import { duration, followResume, saveFailed, useDrive, useDriveAction } from '@/features/drive/useDrive';
import { color } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Screen, SectionTitle } from '@/ui/Screen';
import { Fact, s } from '@/winding/WindingPage';

export default function Recovery() {
  const state = useDrive();
  const action = useDriveAction();
  const insets = useSafeAreaInsets();
  const [gps, setGps] = useState('확인 중');
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    let active = true;
    getActiveSession().then(async session => {
      if (!active) return;
      if (session?.mode === 'circuit') {
        router.replace('/circuit/records');
        return;
      }
      const phase = await drive.enter();
      if (active && phase === 'live') router.replace('/drive');
      if (active) { setLoadError(''); setChecked(true); }
    }).catch(() => { if (active) setLoadError('저장된 일지를 읽을 수 없어요.'); });
    return () => { active = false; };
  }, [attempt]);
  useFocusEffect(useCallback(() => {
    let active = true;
    const refresh = () => gpsStatus().then(status => {
      if (active) setGps(`위치 권한 ${status.granted ? '허용' : '없음'} · GPS ${status.enabled ? '켜짐' : '꺼짐'}`);
    }).catch(() => { if (active) setGps('확인 불가'); });
    void refresh();
    const listener = onForegroundChange(foreground => { if (foreground) void refresh(); });
    return () => { active = false; listener.remove(); };
  }, []));
  const enabled = (state.phase === 'rest' || state.phase === 'recovery') && !action.busy;
  // No open journal (none saved, or closed or discarded elsewhere): offer a way out, not dead buttons.
  const closed = checked && !loadError && !action.busy && (state.phase === 'idle' || state.phase === 'done');
  function discard() {
    Alert.alert('이 일지를 폐기할까요?', '이 일지와 함께 저장된 궤적을 기기에서 삭제합니다.', [
      { text: '취소', style: 'cancel' }, { text: '폐기', style: 'destructive', onPress: () => void action.run(async () => {
        await drive.discard(); router.replace('/explore');
      }, '폐기하지 못했어요.') },
    ]);
  }
  return <Screen><ScrollView>
    <SectionTitle>RECOVERY</SectionTitle>
    <View style={s.content}>
      <Text style={s.caption}>와인딩 · 신호와 세션 복구</Text>
      <Text style={s.title}>{state.row?.status === 'active' ? '기록을 복구할까요?' : '주행 복구'}</Text>
      {state.row?.status === 'active' && <>
        <View style={[s.panel, { borderLeftColor: color.shared }]}>
          <Text style={s.name}>{state.course?.name ?? '와인딩 일지'}</Text>
          <Fact label="마지막 저장 시각" value={state.savedUtc === null ? '확인 불가' : new Date(state.savedUtc).toLocaleString('ko-KR')} />
          {state.phase === 'recovery' && <Fact label="저장 후 공백 · 기기 시각 기준"
            value={state.gapMs === null ? '길이 확인 불가' : duration(state.gapMs)} />}
          <Fact label="저장된 미확인 시간" value={duration(state.row.unknown_ms)} />
        </View>
        {state.phase === 'recovery' && <Text style={s.body}>이전 기록은 보존됐어요. 재실행 사이의 공백은 확인된 구간 합계에서 제외합니다.</Text>}
      </>}
      <Fact label="위치 상태" value={gps} />
      <ActionButton label="권한 확인" variant="secondary" onPress={() => router.push('/permissions')} />
      {state.row?.status === 'active' && <ActionButton label="폐기" variant="secondary" disabled={!enabled} onPress={discard} />}
      {!!loadError && <ActionButton label="다시 열기" onPress={() => setAttempt(n => n + 1)} />}
      {closed && <ActionButton label="탐색으로" variant="secondary" onPress={() => router.replace('/explore')} />}
      {!!(closed || action.error || loadError) && <Text accessibilityRole="alert" style={s.caption}>
        {closed ? '열린 일지가 없어요.' : action.error || loadError}
      </Text>}
    </View>
  </ScrollView><View style={[s.footer, { paddingBottom: Math.max(8, insets.bottom) }]}>
    <ActionButton label="이어서 기록" disabled={!enabled} onPress={() => void action.run(async () => {
      followResume(await drive.resume());
    }, '재개하지 못했어요.')} />
    <ActionButton label={action.error === saveFailed && !closed ? '다시 저장' : '여기까지 저장'} disabled={!enabled} variant="secondary"
      onPress={() => void action.run(async () => {
        const sessionId = await drive.finish();
        router.replace({ pathname: '/drive/result/[sessionId]', params: { sessionId } });
      }, saveFailed)} />
  </View></Screen>;
}
