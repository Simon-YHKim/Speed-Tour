import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { drive } from '@/features/drive/controller';
import { duration, useDrive, useDriveAction } from '@/features/drive/useDrive';
import { font, color } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Fact, s, WindingPage } from '@/winding/WindingPage';

export default function DriveRest() {
  const state = useDrive();
  const action = useDriveAction();
  const [loadError, setLoadError] = useState('');
  useEffect(() => {
    let active = true;
    drive.enter().then(async phase => {
      if (!active) return;
      if (phase === 'live') router.replace('/drive');
      if (phase === 'idle') setLoadError('열린 일지가 없어요.');
    }).catch(() => { if (active) setLoadError('일지를 확인할 수 없어요.'); });
    return () => { active = false; };
  }, []);
  if (state.phase === 'recovery') return <Redirect href="/recovery" />;
  const enabled = state.phase === 'rest' && !action.busy;
  const m = state.metrics;
  return <WindingPage section="DRIVE PAUSED" footer={<>
    <ActionButton label="같은 일지 재개" variant="winding" disabled={!enabled}
      onPress={() => void action.run(async () => { await drive.resume(); router.replace('/drive'); }, '재개하지 못했어요.')} />
    <ActionButton label={action.error ? '다시 저장' : '종료하고 저장'} variant="secondary" disabled={!enabled}
      onPress={() => void action.run(async () => {
        const sessionId = await drive.finish();
        router.replace({ pathname: '/drive/result/[sessionId]', params: { sessionId } });
      }, '저장에 실패했어요. 다시 저장해 주세요.')} />
  </>}>
    <Text style={s.caption}>{state.course?.name}</Text>
    <Text style={s.title}>일시정지</Text>
    {!!m && <><View style={s.panel}>
      <Text style={s.caption}>정지 시점 경과시간</Text>
      <Text style={{ color: color.paper, fontFamily: font.display, fontSize: 46 }}>
        {duration(state.pausedAt ?? m.totals.elapsedMs)}
      </Text>
    </View>
      <Fact label="이동" value={duration(m.totals.movingMs)} />
      <Fact label="정차·휴식" value={duration(m.totals.stoppedMs)} />
      <Fact label="미확인" value={duration(m.totals.unknownMs)} />
    </>}
    <ActionButton label="신호 확인" variant="secondary" disabled={action.busy} onPress={() => router.replace('/recovery')} />
    {!!(action.error || loadError || state.notice) && <Text style={s.caption} accessibilityRole="alert">{action.error || loadError || state.notice}</Text>}
  </WindingPage>;
}
