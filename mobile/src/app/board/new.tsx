import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BoardError, boardErrorMessage, createPost } from '@/adapters/board';
import { CityPicker } from '@/board/CityPicker';
import { boardSpans, CourseCanvas, fitView, pointSpan } from '@/board/CourseCanvas';
import {
  addPoint, cityByKey, cleanNote, cleanTitle, courseLimits, draftProblems, longestRun, nearestCity, routeMeters, simplifyTrace,
  type DraftProblem,
} from '@/board/course';
import { currentStopPoint, saveLastCity } from '@/board/local';
import { useLastKnownPosition } from '@/geo/useLastKnownPosition';
import type { Coordinate } from '@/geo/nearby';
import { maxGapMs } from '@/domain/drive';
import { hasActiveSession } from '@/storage/proximity';
import { listJournals, readJournalTrace, type Journal } from '@/storage/journal';
import { color, font, minTarget, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Screen } from '@/ui/Screen';
import { useStillFocused } from '@/ui/useStillFocused';
import { formatDistance } from '@/winding/catalog';
import { Choice, s } from '@/winding/WindingPage';

const seoul = { lat: 37.5665, lon: 126.978 };
const problemText: Record<DraftProblem, string> = {
  city: '올릴 시·군을 골라 주세요.',
  title: `제목은 ${courseLimits.title[0]}~${courseLimits.title[1]}자로 써 주세요.`,
  note: `메모는 ${courseLimits.note}자까지예요.`,
  points: '지도에 점을 두 개 이상 찍어 주세요.',
  short: '코스가 너무 짧아요. 100m 이상으로 그려 주세요.',
  long: '코스가 너무 길어요. 300km 안으로 나눠 올려 주세요.',
};
const driveText = {
  checking: '주행 기록 중인지 확인하는 중…',
  recording: '주행 기록 중에는 코스를 만들 수 없어요. 기록을 마치고 차를 세운 뒤에 열어 주세요.',
  unknown: '주행 기록 중인지 확인하지 못했어요. 앱을 다시 연 뒤에 시도해 주세요.',
} as const;

const hereText = {
  permission: '정확한 위치 권한이 있어야 현재 위치를 넣을 수 있어요.',
  moving: '차가 멈춘 것을 확인하지 못했어요. 차를 세운 뒤 다시 눌러 주세요.',
  inaccurate: '위치가 아직 부정확해요(50m 넘게 흔들려요). 잠시 뒤 다시 눌러 주세요.',
  unavailable: '현재 위치를 읽지 못했어요.',
} as const;
const journalDate = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');

/** Draw a course for the board: tap the map, add where you are while stopped, or take a journal trace. */
export default function NewCourseScreen() {
  const params = useLocalSearchParams<{ city?: string }>();
  const here = useLastKnownPosition();
  const insets = useSafeAreaInsets();
  const start = cityByKey.get(params.city ?? '');
  const [points, setPoints] = useState<Coordinate[]>([]);
  const [view, setView] = useState<{ center: Coordinate; span: number } | null>(null);
  const [city, setCity] = useState<string | null>(start?.key ?? null);
  const [picking, setPicking] = useState(false);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [notice, setNotice] = useState('');
  const [sending, setSending] = useState(false);
  // The editor opens only once a drive is known not to be recording; a failed check keeps it closed.
  const [drive, setDrive] = useState<'checking' | 'recording' | 'unknown' | 'none'>('checking');
  const [journals, setJournals] = useState<Journal[] | null>(null);
  // Async steps (the GPS fix, sending) finish later: they add to the latest points, and they move to another
  // screen only while this one is still in front.
  const latest = useRef(points);
  const focused = useStillFocused();
  useEffect(() => { latest.current = points; }, [points]);

  useFocusEffect(useCallback(() => {
    let live = true;
    hasActiveSession().then(active => { if (live) setDrive(active ? 'recording' : 'none'); },
      () => { if (live) setDrive('unknown'); });
    return () => { live = false; };
  }, []));

  const center = view?.center ?? start ?? here ?? seoul;
  const span = view?.span ?? pointSpan;
  const suggested = points.length ? nearestCity(points[0])?.key ?? null : null;
  const chosenCity = city ?? suggested;
  const problems = draftProblems({ city: chosenCity, title, note, points });
  const meters = routeMeters(points);

  if (drive !== 'none') {
    return <Screen title="코스 올리기" onBack={() => router.back()}><View style={s.content}>
      <Text accessibilityRole={drive === 'checking' ? undefined : 'alert'} style={s.body}>{driveText[drive]}</Text>
      {drive !== 'checking' && <ActionButton label="돌아가기" variant="secondary" forward={false} onPress={() => router.back()} />}
    </View></Screen>;
  }

  function update(next: Coordinate[]) {
    latest.current = next;
    setPoints(next);
  }

  function add(point: Coordinate) {
    const current = latest.current;
    const next = addPoint(current, point);
    if (next.length === current.length) {
      setNotice(current.length >= courseLimits.maxPoints ? `점은 ${courseLimits.maxPoints}개까지예요.` : '한국 안의 같은 자리가 아닌 곳을 찍어 주세요.');
      return;
    }
    setNotice('');
    update(next);
  }

  const zoom = (delta: 1 | -1) => {
    const index = boardSpans.findIndex(value => value <= span);
    const next = boardSpans[Math.max(0, Math.min(boardSpans.length - 1, (index < 0 ? boardSpans.length - 1 : index) + delta))];
    setView({ center, span: next });
  };

  async function addHere() {
    setNotice('현재 위치를 읽는 중…');
    const result = await currentStopPoint().catch(() => ({ problem: 'unavailable' as const }));
    if ('problem' in result) {
      setNotice(hereText[result.problem]);
      return;
    }
    add(result.point);
    setView({ center: result.point, span });
  }

  async function openJournals() {
    try {
      setJournals((await listJournals()).filter(journal => journal.hasTrace).slice(0, 20));
    } catch {
      setNotice('일지를 읽지 못했어요.');
    }
  }

  async function importJournal(journal: Journal) {
    setJournals(null);
    try {
      // A signal gap is not joined with a straight line: only the longest unbroken stretch comes in.
      const { run, runs } = longestRun(await readJournalTrace(journal.session_id), maxGapMs);
      const trace = simplifyTrace(run);
      if (trace.length < 2) {
        setNotice('이 일지에는 쓸 수 있는 경로가 없어요.');
        return;
      }
      update(trace);
      setView(fitView(trace) ?? { center: trace[0], span: pointSpan });
      setNotice(`${runs > 1 ? `신호가 끊긴 곳이 있어 가장 긴 연속 구간만 ` : '일지 경로를 '}점 ${trace.length}개로 줄여 가져왔어요. ` +
        '출발·도착이 집이나 회사 근처면 첫 점·마지막 점을 지워 주세요.');
    } catch {
      setNotice('일지 경로를 읽지 못했어요.');
    }
  }

  async function send() {
    if (problems.length || !chosenCity || sending) return;
    setSending(true);
    setNotice('');
    try {
      // A drive may have started since the screen opened.
      const active = await hasActiveSession().catch(() => null);
      if (active !== false) {
        setDrive(active ? 'recording' : 'unknown');
        setSending(false);
        return;
      }
      const post = await createPost({ city: chosenCity, title: cleanTitle(title), note: cleanNote(note), points });
      void saveLastCity(post.city);
      if (focused.current) router.replace({ pathname: '/board/[id]', params: { id: post.id } });
    } catch (error) {
      setNotice(boardErrorMessage[error instanceof BoardError ? error.kind : 'offline']);
      setSending(false);
    }
  }

  return <Screen title="코스 올리기" onBack={() => router.canGoBack() ? router.back() : router.navigate('/board')}>
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag"
      contentContainerStyle={{ paddingBottom: Math.max(space.lg, insets.bottom) }}>
      <View style={s.content}>
        <Text style={s.body}>지도를 끌어 옮기고, 코스를 따라 탭해서 점을 찍어요. 두 손가락으로 벌리면 확대돼요.</Text>
        <CourseCanvas points={points} center={center} spanKm={span} onAdd={add}
          onMove={next => setView({ center: next, span })} onZoom={zoom} />
        <Text accessibilityLiveRegion="polite" style={s.name}>
          점 {points.length}/{courseLimits.maxPoints} · {formatDistance(meters / 1000)}
        </Text>
        <View style={styles.wrap}>
          <ActionButton label="축소" variant="secondary" forward={false} onPress={() => zoom(-1)} />
          <ActionButton label="확대" variant="secondary" forward={false} onPress={() => zoom(1)} />
          <ActionButton label="가운데에 점 찍기" variant="secondary" forward={false} onPress={() => add(center)} />
        </View>
        <View style={styles.wrap}>
          <ActionButton label="마지막 점 지우기" variant="secondary" forward={false} disabled={!points.length}
            onPress={() => update(points.slice(0, -1))} />
          <ActionButton label="첫 점 지우기" variant="secondary" forward={false} disabled={!points.length}
            onPress={() => update(points.slice(1))} />
          <ActionButton label="모두 지우기" variant="secondary" forward={false} disabled={!points.length}
            onPress={() => update([])} />
        </View>
        <View style={styles.wrap}>
          <ActionButton label="현재 위치 추가" variant="secondary" forward={false} onPress={() => void addHere()} />
          <ActionButton label="내 일지 경로 가져오기" variant="secondary" forward={false} onPress={() => void openJournals()} />
        </View>
        {journals && <View style={[s.panel, styles.gap]}>
          <Text style={s.name}>경로를 저장한 일지</Text>
          {journals.length === 0 && <Text style={s.caption}>경로 저장을 켠 일지가 없어요.</Text>}
          {journals.map(journal => <Choice key={journal.session_id} selected={false}
            label={`${journal.courseName} · ${journalDate(journal.started_utc_ms)}`} onPress={() => void importJournal(journal)} />)}
          <ActionButton label="닫기" variant="secondary" forward={false} onPress={() => setJournals(null)} />
        </View>}
        {!!notice && <Text accessibilityRole="alert" style={s.body}>{notice}</Text>}

        <View style={[s.panel, styles.gap]}>
          <Text style={s.caption}>올릴 곳</Text>
          <Text style={s.name}>{chosenCity ?? '아직 정하지 않았어요'}{!city && chosenCity ? ' (첫 점 기준 추천)' : ''}</Text>
          <ActionButton label={picking ? '지역 고르기 닫기' : '지역 바꾸기'} variant="secondary" forward={false}
            onPress={() => setPicking(!picking)} />
          {picking && <CityPicker selected={chosenCity} suggested={suggested}
            onSelect={key => { setCity(key); setPicking(false); }} />}
        </View>
        <Text style={s.caption}>제목</Text>
        <TextInput accessibilityLabel="제목" value={title} onChangeText={setTitle} maxLength={courseLimits.title[1] + 10}
          placeholder="예: 미시령 옛길 아침 코스" placeholderTextColor={color.mutedText} style={styles.input} />
        <Text style={s.caption}>메모 (선택)</Text>
        <TextInput accessibilityLabel="메모" value={note} onChangeText={setNote} multiline maxLength={courseLimits.note + 50}
          placeholder="노면, 통제 시간, 쉬어 갈 곳" placeholderTextColor={color.mutedText} style={[styles.input, styles.note]} />
        <Text style={s.caption}>회원이면 누구나 볼 수 있어요. 집·회사처럼 나를 알 수 있는 곳은 점으로 남기지 마세요. 사진은 올라가지 않아요.</Text>
        {points.length > 0 && problems.map(problem => <Text key={problem} style={s.caption}>· {problemText[problem]}</Text>)}
        <ActionButton label={sending ? '올리는 중…' : '게시판에 올리기'} disabled={problems.length > 0 || sending}
          onPress={() => void send()} />
      </View>
    </ScrollView>
  </Screen>;
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  gap: { gap: space.sm },
  input: { minHeight: minTarget, color: color.paper, fontSize: font.body, paddingHorizontal: space.md,
    borderWidth: 1, borderColor: color.line, backgroundColor: color.panel },
  note: { minHeight: 96, paddingTop: space.sm, textAlignVertical: 'top' },
});
