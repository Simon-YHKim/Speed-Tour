import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { demoCue, demos, type Lead, type NotePreferences, type Output, type Phrasing } from '@/codriver/preview';
import { usePreviewSpeech } from '@/codriver/usePreviewSpeech';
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
const phrases: [Phrasing, string][] = [['short', '짧게'], ['full', '문장형']];

export default function Codriver() {
  const { kind: initial } = useLocalSearchParams<{ kind?: string }>();
  const [profile, setProfile] = useState(initial === 'circuit' ? 2 : 0);
  const [index, setIndex] = useState(0);
  const [phrasing, setPhrasing] = useState<Phrasing>('short');
  const [options, setOptions] = useState(false);
  const [lost, setLost] = useState(false);
  const { listen, cancel, playback, hidden, message } = usePreviewSpeech();
  const [preferences, setPreferences] = useState<NotePreferences | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState('');
  const kind = demos[profile].surfaceMode === 'winding' ? 'road' : 'circuit';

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
    setPending(true);
    try {
      await writeTransaction(tx => tx.runAsync('UPDATE codriver_preferences SET output = ?, lead = ? WHERE kind = ?',
        next.output, next.lead, kind));
      setPreferences(next);
      setFailure('');
    } catch { setFailure('설정 저장에 실패했어요. 다시 선택해 주세요.'); }
    finally { setPending(false); }
  }

  const cue = demoCue(profile, index, preferences?.lead ?? 'normal', phrasing);
  const speaking = playback !== 'idle';

  return <JournalPage circuit={kind === 'circuit'} section="CO-DRIVER" footer={
    <ActionButton label="돌아가기" onPress={() => router.canGoBack() ? router.back() : router.replace('/settings')} />
  }>
    <Text style={s.title}>코드라이버 정차 연습</Text>
    <Text style={s.accent}>합성 예시 · 실제 기록 없음</Text>
    <Text style={s.caption}>짧은 한국어로 굽이 순서를 익혀 보세요. 실주행 음성 안내는 지원하지 않아요.</Text>
    <View style={styles.row} accessibilityRole="radiogroup">
      {labels.map((label, i) => <Choice key={label} label={label} selected={i === profile} disabled={pending}
        onPress={() => {
          cancel();
          if (demos[i].surfaceMode !== demos[profile].surfaceMode) setPreferences(null);
          setProfile(i); setIndex(0); setLost(false);
        }} />)}
    </View>
    {!!failure && <Text style={s.caption} accessibilityRole="alert">{failure}</Text>}
    {preferences && <>
      <CatalogOption label={options ? '연습 옵션 닫기' : '연습 옵션'} expanded={options}
        onPress={() => { cancel(); setOptions(!options); }} />
      {options && <View style={s.panel}>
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
          <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="연습 표현">
            <Text style={s.name}>연습 표현</Text>
            {phrases.map(([value, label]) => <Choice key={value} label={label} selected={phrasing === value}
              disabled={pending} onPress={() => { cancel(); setPhrasing(value); }} />)}
          </View>
        <Text style={s.caption}>음성은 기기의 한국어 음성을 사용해요. 무음 센서 검증은 소리 없이 관측만 남기는 별도 기능이에요.</Text>
      </View>}
      {preferences.output === 'off' ? <Text style={s.caption}>안내가 꺼져 있어요.</Text> : <>
        <View style={s.panel}>
          <View style={styles.row}>
            <Text style={s.caption}>연습 노트 {index + 1} / {demos[profile].notes.length}</Text>
            {speaking && <Text style={s.accent}>{playback === 'first' ? '첫 굽이' : playback === 'next' ? '다음 굽이' : '듣는 중'}</Text>}
          </View>
          {lost ? <Text style={s.name}>신호 대기 · 안내 보류</Text> : hidden ? <View style={styles.cover}>
            <Text style={s.name}>어느 쪽으로 굽었나요?</Text>
            <Text style={s.caption}>들린 순서대로 떠올린 뒤 답을 확인하세요.</Text>
          </View> : <>
            <View style={styles.turns} accessible accessibilityLabel={cue.text}>
              <View style={styles.turn}>
                <Image source={kit[cue.turn === 'right' ? 'bend-right' : 'bend-left']} style={styles.icon} accessible={false} />
                <View style={styles.turnText}>
                  <Text style={styles.distance}>{cue.meters} m</Text>
                  <Text style={[s.name, playback === 'first' && styles.active]}>{cue.label}</Text>
                </View>
              </View>
              {cue.next && <View style={[styles.turn, styles.next]}>
                <Image source={kit[cue.next.turn === 'right' ? 'bend-right' : 'bend-left']} style={styles.smallIcon} accessible={false} />
                <View style={styles.turnText}>
                  <Text style={s.caption}>이어서</Text>
                  <Text style={[s.name, playback === 'next' && styles.active]}>{cue.next.label}</Text>
                </View>
              </View>}
            </View>
            <Text style={s.body} accessible={false}>{cue.text}</Text>
          </>}
        </View>
        {preferences.output === 'voice_visual' && !lost && <View style={styles.row}>
          {speaking ? <CatalogOption label="듣기 중지" onPress={cancel} /> : hidden ? <>
            <CatalogOption label="답 보기" onPress={cancel} />
            <CatalogOption label="다시 듣기" onPress={() => listen(cue, 'hidden')} />
          </> : <>
            {options && phrasing === 'short' && <CatalogOption label="리듬 듣기" onPress={() => listen(cue, 'rhythm')} />}
            <CatalogOption label={phrasing === 'short' ? '기본음 듣기' : '음성 미리듣기'}
              accessibilityLabel={phrasing === 'short' ? '음성 미리듣기 · 기본음 듣기' : '음성 미리듣기'}
              onPress={() => listen(cue, 'plain')} />
            {options && <CatalogOption label="가리고 듣기" onPress={() => listen(cue, 'hidden')} />}
          </>}
        </View>}
        <View style={styles.row}>
          {!lost && <CatalogOption label="다음 노트" onPress={() => {
            cancel(); setIndex(i => (i + 1) % demos[profile].notes.length);
          }} />}
          {(options || lost) && <CatalogOption label={lost ? '신호 복구 체험' : 'GPS 끊김 체험'} onPress={() => {
            cancel(); setLost(!lost);
          }} />}
        </View>
        {!!message && <Text accessibilityLiveRegion="polite" style={s.caption}>{message}</Text>}
      </>}
    </>}
  </JournalPage>;
}

const styles = StyleSheet.create({
  active: { color: color.shared, textDecorationLine: 'underline' },
  cover: { gap: space.xs, minHeight: 92, justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  turns: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, paddingVertical: space.sm },
  turn: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexBasis: 146, flexGrow: 1 },
  turnText: { flexShrink: 1 },
  next: { flexBasis: 132, borderLeftWidth: 1, borderColor: color.line, paddingLeft: space.sm },
  distance: { fontFamily: font.display, color: color.paper, fontSize: 36 },
  icon: { width: 54, height: 54 },
  smallIcon: { width: 24, height: 24 },
});
