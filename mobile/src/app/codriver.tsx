import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';

import { demoCue, demos, type Lead, type NotePreferences, type Output } from '@/codriver/preview';
import { JournalPage } from '@/features/journal/JournalPage';
import { kit } from '@/kit';
import { getDatabase } from '@/storage/database';
import { writeTransaction } from '@/storage/sessionWriter';
import { color, font, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { CatalogOption } from '@/ui/CatalogOption';
import { Choice, s } from '@/winding/WindingPage';

const labels = ['미시령 A → B', '미시령 B → A', '인제 풀'];
const outputs: [Output, string][] = [['off', '끔'], ['visual', '화면만'], ['voice_visual', '음성 + 화면']];
const leads: [Lead, string][] = [['late', '늦게'], ['normal', '보통'], ['early', '일찍']];
const fallback = '한국어 음성을 사용할 수 없어 화면으로만 표시합니다.';

export default function Codriver() {
  const { kind: initial } = useLocalSearchParams<{ kind?: string }>();
  const [profile, setProfile] = useState(initial === 'circuit' ? 2 : 0);
  const [index, setIndex] = useState(0);
  const [lost, setLost] = useState(false);
  const [message, setMessage] = useState('');
  const [preferences, setPreferences] = useState<NotePreferences | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState('');
  const token = useRef(0);
  const kind = demos[profile].surfaceMode === 'winding' ? 'road' : 'circuit';
  const cancel = useCallback(() => {
    token.current++;
    void Speech.stop().catch(() => {});
  }, []);

  useFocusEffect(useCallback(() => {
    const change = AppState.addEventListener('change', state => { if (state !== 'active') cancel(); });
    const blur = AppState.addEventListener('blur', cancel);
    return () => { change.remove(); blur.remove(); cancel(); };
  }, [cancel]));

  useEffect(() => {
    let alive = true;
    getDatabase().then(db => db.getFirstAsync<NotePreferences>(
      'SELECT output, lead FROM codriver_preferences WHERE kind = ?', kind)).then(value => {
      if (!value) throw new Error();
      if (alive) { setPreferences(value); setFailure(''); }
    }).catch(() => { if (alive) setFailure('설정을 불러오지 못했어요.'); });
    return () => { alive = false; };
  }, [kind]);

  async function change(next: NotePreferences) {
    cancel();
    setMessage('');
    setPending(true);
    try {
      await writeTransaction(tx => tx.runAsync('UPDATE codriver_preferences SET output = ?, lead = ? WHERE kind = ?',
        next.output, next.lead, kind));
      setPreferences(next);
      setFailure('');
    } catch { setFailure('설정 저장에 실패했어요. 다시 선택해 주세요.'); }
    finally { setPending(false); }
  }

  const cue = demoCue(profile, index, preferences?.lead ?? 'normal');
  async function listen() {
    const request = ++token.current;
    const fail = () => { if (token.current === request) setMessage(fallback); };
    try {
      await Speech.stop();
      const voices = await Speech.getAvailableVoicesAsync();
      const korean = voices.find(v => /^ko($|[-_])/i.test(v.language) && !/network/i.test(v.identifier));
      if (!korean) return fail();
      if (request !== token.current || AppState.currentState !== 'active') return;
      setMessage('한국어 예시를 재생하고 있어요.');
      Speech.speak(cue.text, { language: 'ko-KR', voice: korean.identifier, onError: fail,
        onDone: () => { if (token.current === request) setMessage('미리듣기가 끝났어요.'); } });
    } catch { fail(); }
  }

  return <JournalPage circuit={kind === 'circuit'} section="CO-DRIVER" footer={
    <ActionButton label="돌아가기" onPress={() => router.canGoBack() ? router.back() : router.replace('/settings')} />
  }>
    <Text style={s.title}>코드라이버</Text>
    <Text style={s.accent}>정차 중 연습 · 합성 예시</Text>
    <Text style={s.caption}>GPS와 연결되지 않으며 주행 중에는 안내하지 않습니다.</Text>
    <View style={styles.row} accessibilityRole="radiogroup">
      {labels.map((label, i) => <Choice key={label} label={label} selected={i === profile} disabled={pending}
        onPress={() => {
          cancel();
          if (demos[i].surfaceMode !== demos[profile].surfaceMode) setPreferences(null);
          setProfile(i); setIndex(0); setLost(false); setMessage('');
        }} />)}
    </View>
    {!!failure && <Text style={s.caption} accessibilityRole="alert">{failure}</Text>}
    {preferences && <>
      <Text style={s.name}>{kind === 'road' ? '와인딩' : '서킷'} 안내 방식</Text>
      <View style={styles.row} accessibilityRole="radiogroup">
        {outputs.map(([output, label]) => <Choice key={output} label={label} selected={preferences.output === output}
          disabled={pending} onPress={() => void change({ ...preferences, output })} />)}
      </View>
      <Text style={s.name}>호출 시점</Text>
      <View style={styles.row} accessibilityRole="radiogroup">
        {leads.map(([lead, label]) => <Choice key={lead} label={label} selected={preferences.lead === lead}
          disabled={pending} onPress={() => void change({ ...preferences, lead })} />)}
      </View>
      {preferences.output === 'off' ? <Text style={s.caption}>안내가 꺼져 있어요.</Text> : <>
        <View style={s.panel}>
          <Text style={s.caption}>연습 노트 {index + 1} / {demos[profile].notes.length}</Text>
          {lost ? <Text style={s.name}>신호 대기 · 안내 보류</Text> : <>
            <View style={styles.row}>
              <Image source={kit[cue.turn === 'right' ? 'bend-right' : 'bend-left']} style={styles.icon} accessible={false} />
              <Text style={styles.distance}>{cue.meters} m</Text>
              <Text style={s.name}>{cue.label}</Text>
            </View>
            <Text style={s.body}>{cue.text}</Text>
          </>}
        </View>
        <View style={styles.row}>
          {preferences.output === 'voice_visual' && !lost && <CatalogOption label="음성 미리듣기" onPress={listen} />}
          {!lost && <CatalogOption label="다음 노트" onPress={() => {
            cancel(); setMessage(''); setIndex(i => (i + 1) % demos[profile].notes.length);
          }} />}
          <CatalogOption label={lost ? '신호 복구 체험' : 'GPS 끊김 체험'} onPress={() => {
            cancel(); setMessage(''); setLost(!lost);
          }} />
        </View>
        {!!message && <Text accessibilityLiveRegion="polite" style={s.caption}>{message}</Text>}
      </>}
    </>}
  </JournalPage>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  distance: { fontFamily: font.display, color: color.paper, fontSize: 28 },
  icon: { width: 36, height: 36 },
});
