import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { router, useLocalSearchParams } from 'expo-router';
import { act } from 'react';
import { createRoot } from 'test-renderer';

import Records from '@/app/(tabs)/records';
import Result from '@/app/drive/result/[sessionId]';
import { TrialSummary } from '@/features/drive/TrialSummary';
import { driveDateTime } from '@/features/journal/JournalSummary';
import JournalDetail from '@/app/journal/[sessionId]';
import { trackFor } from '@/archive/catalog';
import { beginCircuit, saveCircuit } from '@/circuit/storage';
import { getCourseRoad } from '@/data/road';
import { haversineKm } from '@/geo/nearby';
import { readSessionVehicle, setSessionVehicle } from '@/profile/store';
import { getDatabase } from '@/storage/database';
import { getJournal, readSessionNote } from '@/storage/journal';
import { finishSession, getActiveSession, startRoadSession } from '@/storage/sessions';
import { writeTracePreference } from '@/storage/tracePreference';
import { findCourse } from '@/winding/catalog';
import { sessionDatabase } from '../../../tests/support/sessionDatabase';

jest.mock('@/storage/database', () => ({ getDatabase: jest.fn() }));
jest.mock('@/data/road', () => ({ getCourseRoad: jest.fn(() => null) }));
const mockKv = new Map();
jest.mock('expo-sqlite/kv-store', () => ({ Storage: {
  getItemAsync: async key => mockKv.get(key) ?? null,
  setItemAsync: async (key, value) => { mockKv.set(key, value); },
  removeItemAsync: async key => mockKv.delete(key),
} }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn() },
  useLocalSearchParams: jest.fn(),
  useFocusEffect: effect => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 20, left: 0, right: 0 }) }));

let root, db;
const id = 'journal';
const started = 1700000000000;
const start = (sessionId = id, startedUtcMs = started, traceOptedIn = false) => startRoadSession({
  sessionId, venueId: 'SS1', layoutId: 'SS1::road', direction: 'AB', startedUtcMs, traceOptedIn,
});
const finish = (traces = [], endEvidence = 'arrival') => finishSession({
  sessionId: id, revision: 0, eventKey: 'finish', tick: 1872000, epoch: 'road/1700000000000/a', activity: 'moving',
  lastFixUtcMs: started + 1872000, totals: { elapsedMs: 1872000, movingMs: 1575000, stoppedMs: 240000, unknownMs: 57000, lapCount: 0 },
  distanceM: 5370, complete: false, endEvidence,
}, started + 1872000, traces);
const all = label => root.container.queryAll(node => node.props.accessibilityLabel === label);
const text = label => root.container.queryAll(node => node.children.includes(label));
const unknownTimeNote = () => root.container.queryAll(node =>
  node.children.includes('미확인 = 위치 신호가 끊겨 이동·정차를 알 수 없던 시간이에요.'));
const button = label => all(label).find(node => node.props.onClick);
const tap = async label => act(async () => button(label).props.onClick());
const screen = async element => act(async () => root.render(element));

it('shows the proposed wording and an explicit empty state in the trial summary', async () => {
  const report = { sensorPairs: 4, pairs: 7, held: 2,
    events: [{ at: 200, remaining: 60, elapsedMs: 15000, side: '오른쪽', usedMotion: true, braking: true, status: '예고' }] };
  await screen(<TrialSummary report={report} />);
  expect(root.container.queryAll(n => n.children.includes('코드라이버 무음 검증')).length).toBeGreaterThan(0);
  expect(root.container.queryAll(n => n.children.includes('60미터, 오른쪽 굽이.')).length).toBeGreaterThan(0);
  await screen(<TrialSummary report={{ ...report, events: [] }} />);
  expect(root.container.queryAll(n => n.children.includes('예고 시점을 통과한 굽이가 없어요.')).length).toBeGreaterThan(0);
});

beforeEach(() => {
  jest.clearAllMocks();
  mockKv.clear();
  const memory = sessionDatabase();
  db = memory.db;
  db.exec('PRAGMA foreign_keys = OFF');
  getDatabase.mockResolvedValue({
    ...memory.connection, getAllAsync: async (sql, ...params) => db.prepare(sql).all(...params),
  });
  useLocalSearchParams.mockReturnValue({ sessionId: id });
  root = createRoot();
});
afterEach(async () => {
  await act(async () => root.unmount());
  db.close();
});

it('shows the rounded result, saves a memo, and opens the linked journal', async () => {
  await start();
  await finish();
  await setSessionVehicle(id, { id: 'v1', name: 'MX-5', kind: 'roadster' });
  await screen(<Result />);
  expect(text('진출점까지 기록')).toHaveLength(1);
  expect(text('일지를 저장했어요')).toHaveLength(1);
  expect(text('MX-5')).toHaveLength(1);
  expect(text('이동 여부 미확인 57초 · 시간을 확인할 수 없는 공백 제외')).toHaveLength(1);
  expect(all('확인된 이동 시간, 26분 15초').length).toBeGreaterThan(0);
  expect(unknownTimeNote()).toHaveLength(1);
  for (const label of ['확인된 구간 합계, 31분 12초', '이동, 26분 15초', '정차, 4분', '미확인, 57초', '관측 거리, 5.4킬로미터']) {
    expect(all(label).length).toBeGreaterThan(0);
  }
  const input = all('주행 메모, 선택 입력').find(node => node.props.onChangeText);
  await act(async () => input.props.onChangeText('정상 부근 전망'));
  await tap('메모 저장');
  expect(await readSessionNote(id)).toBe('정상 부근 전망');
  await tap('일지 보기');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/journal/[sessionId]', params: { sessionId: id } });
  await tap('기록함');
  expect(router.navigate).toHaveBeenCalledWith('/records');
});

it.each([['ended', '중간 종료'], [null, '종료 지점 미확인']])('shows the saved outcome for %s', async (evidence, label) => {
  await start();
  await finish([], evidence);
  await screen(<Result />);
  expect(root.container.queryAll(node => node.children.includes(label))).toHaveLength(1);
});

it('retries the same pending result after a transaction failure', async () => {
  await start();
  await screen(<Result />);
  db.exec("CREATE TEMP TRIGGER fail_finish BEFORE UPDATE OF status ON sessions BEGIN SELECT RAISE(ABORT, 'disk full'); END");
  await tap('다시 저장');
  expect((await getActiveSession()).session_id).toBe(id);
  expect(text('일지를 저장하지 못했어요')).toHaveLength(1);
  expect(text('종료 시각')).toHaveLength(1);
  expect(button('일지 보기')).toBeUndefined();
  expect(button('진행 중 기록 복구')).toBeDefined();
  expect(button('다시 저장')).toBeDefined();
  db.exec('DROP TRIGGER fail_finish');
  await act(async () => {
    const retry = button('다시 저장').props.onClick;
    retry();
    retry();
  });
  expect(await getActiveSession()).toBeNull();
  expect(await getJournal(id)).toMatchObject({ status: 'completed', outcome: 'early' });
  expect(button('일지 보기')).toBeDefined();
  expect(text('여기까지의 일지를 저장했어요')).toHaveLength(1);
});

it('opens only the consented saved trace and asks before either deletion', async () => {
  await writeTracePreference(true);
  await start(id, started, true);
  const sample = { source: 'device', epoch: 'road/1700000000000/a', tick: 1000, lat: 38.22, lon: 128.408, accuracy: 5 };
  await finish([sample, { ...sample, tick: 2000, lon: 128.409 }, { ...sample, tick: 8000, lon: 128.41 }]);
  await screen(<JournalDetail />);
  expect(unknownTimeNote()).toHaveLength(1);
  const map = '코스 선과 저장된 주행 궤적, 북쪽이 위';
  expect(all(map)).toHaveLength(0);
  const paths = () => root.container.queryAll(node => node.type === 'RNSVGPath' && node.props.d).length;
  const previewPaths = paths();
  await tap('정밀 궤적');
  expect(all(map).length).toBeGreaterThan(0);
  expect(paths() - previewPaths).toBe(3);
  // The catalog preview and the recorded samples are distinct. Only the trace has the isolated fix.
  expect(root.container.queryAll(node => node.type === 'RNSVGCircle' && node.props.r === 2)).toHaveLength(1);
  await tap('같은 길 브리핑');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/winding/[id]/briefing', params: { id: 'SS1', direction: 'AB' } });
  await tap('정밀 궤적 삭제');
  expect(text('이 일지의 위치 기록만 지워요. 시간과 거리, 차량, 메모는 남아요.')).toHaveLength(1);
  expect((await getJournal(id)).hasTrace).toBe(true);
  await tap('정밀 궤적 삭제 확인');
  expect(await getJournal(id)).toMatchObject({ hasTrace: false, elapsed_ms: 1872000 });
  expect(all(map)).toHaveLength(0);
  await tap('일지 삭제');
  expect(text('이 일지의 시간과 거리, 메모, 정밀 궤적을 함께 지워요. 차고의 차량은 그대로 남아요.')).toHaveLength(1);
  await tap('취소');
  expect(await getJournal(id)).not.toBeNull();
  await setSessionVehicle(id, { id: 'v1', name: 'MX-5', kind: 'roadster' });
  await tap('일지 삭제');
  await tap('일지 삭제 확인');
  expect(await getJournal(id)).toBeNull();
  // The journal's car goes with it (Gemini Carbon review).
  expect(await readSessionVehicle(id)).toBeNull();
  expect(router.dismissTo).toHaveBeenCalledWith('/records');
});

it('shows recovery above winding records and exposes the empty-state route', async () => {
  await screen(<Records />);
  await tap('와인딩 고르기');
  expect(router.navigate).toHaveBeenCalledWith('/winding');
  await start();
  await finish([], 'ended');
  await start('active', started + 2000000);
  await screen(<JournalDetail />);
  expect(button('정밀 궤적')).toBeUndefined();
  expect(button('정밀 궤적 삭제')).toBeUndefined();
  await screen(<Records />);
  await tap('주행 복구');
  expect(router.push).toHaveBeenCalledWith('/recovery');
  expect(text('공도 · 미완료 기록')).toHaveLength(1);
  await tap(`미시령 옛길, ${driveDateTime(started)}, 차량 미지정, 중간 종료, 확인된 구간 합계 31분 12초, 관측 거리 5.4킬로미터`);
  expect(router.push).toHaveBeenCalledWith({ pathname: '/journal/[sessionId]', params: { sessionId: id } });
});

it('filters real sessions and keeps the garage separate from the saved car', async () => {
  await start();
  await finish();
  await setSessionVehicle(id, { id: 'v1', name: 'MX-5', kind: 'roadster' });
  mockKv.set('profile.v1', JSON.stringify({ nickname: '레인', primaryId: 'v1',
    vehicles: [{ id: 'v1', name: '현재 차량', kind: 'roadster' }] }));
  await beginCircuit('track', trackFor('KR-INJE', 'KR-INJE::full'), false, started + 2000000);
  await saveCircuit({ id: 'track', elapsed: 120000, start: null, laps: [], finished: true });
  await screen(<Records />);
  expect(text('현재 차량')).toHaveLength(1);
  expect(text('MX-5')).toHaveLength(1);
  expect(text('랩 계측 없음')).toHaveLength(1);
  await tap('공도 일지');
  expect(text('랩 계측 없음')).toHaveLength(0);
  await tap('서킷');
  expect(text('MX-5')).toHaveLength(0);
  expect(text('랩 계측 없음')).toHaveLength(1);
  await tap('서킷 기록');
  expect(router.push).toHaveBeenCalledWith('/circuit/records');
});

it('keeps an open circuit above the filters and out of the completed list', async () => {
  await beginCircuit('open', trackFor('KR-INJE', 'KR-INJE::full'), false, started);
  await screen(<Records />);
  expect(text('서킷 · 미완료 세션')).toHaveLength(1);
  expect(text('랩 계측 없음')).toHaveLength(0);
  await tap('공도 일지');
  await tap('서킷 기록 복구');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/circuit/records', params: { sessionId: 'open' } });
});

/** Fixes along the SS1 line at `mps`, one a second, skipping the stretch between `gap` metres. */
function walk(mps, gap = null) {
  const route = findCourse('SS1').route;
  const fixes = [];
  let along = 0, tick = 1000, segment = 1, done = 0;
  while (segment < route.length) {
    const from = route[segment - 1], to = route[segment];
    const length = haversineKm(from, to) * 1000;
    if (along - done > length) { done += length; segment++; continue; }
    const t = length ? (along - done) / length : 0;
    if (!gap || along < gap[0] || along > gap[1]) fixes.push({ source: 'device', epoch: 'road/1700000000000/a', tick,
      lat: from.lat + (to.lat - from.lat) * t, lon: from.lon + (to.lon - from.lon) * t, accuracy: 5 });
    along += mps;
    tick += 1000;
  }
  return fixes;
}

it('reviews a traced drive by kilometre, leaves the gap empty and compares it with nothing', async () => {
  await writeTracePreference(true);
  await start(id, started, true);
  await finish(walk(15, [1200, 1500]));
  await screen(<JournalDetail />);
  expect(text('주행 리뷰')).toHaveLength(0);
  await tap('정밀 궤적');
  expect(root.container.queryAll(node => node.children.includes('주행 리뷰'))).toHaveLength(1);
  const chart = root.container.queryAll(node => String(node.props.accessibilityLabel).startsWith('거리별 속도 그래프'))[0];
  const [, avg, top] = chart.props.accessibilityLabel.match(/평균 시속 (\d+), 최고 시속 (\d+), 신호 끊김 1곳$/);
  expect(Number(avg)).toBeGreaterThanOrEqual(50);
  expect(Number(avg)).toBeLessThanOrEqual(55);
  expect(Number(top)).toBeLessThanOrEqual(56);
  const rows = root.container.queryAll(node => /킬로미터 구간, /.test(String(node.props.accessibilityLabel)));
  expect(rows.length).toBeGreaterThanOrEqual(2);
  expect(rows[0].props.accessibilityLabel).toMatch(/^0에서 1킬로미터 구간, 1분 \d+초, 평균 시속 5\d, 최고 시속 5\d$/);
  expect(rows[1].props.accessibilityLabel).toMatch(/신호 끊김 있음$/);
  expect(root.container.queryAll(node =>
    node.children.includes('이번 주행만 돌아봐요. 다른 주행과 비교하거나 순위를 매기지 않아요.'))).toHaveLength(1);
  expect(root.container.queryAll(node => node.props.strokeDasharray)).toHaveLength(0);
});

it('draws the legal speed limit as a dashed line only when the road data covers the course', async () => {
  await writeTracePreference(true);
  await start(id, started, true);
  await finish(walk(15, [1200, 1500]));
  getCourseRoad.mockReturnValue({ coverage: 0.9, links: [
    { from: 0, to: 0.5, maxKmh: 60, linkId: 'a' }, { from: 0.5, to: 1, maxKmh: 70, linkId: 'b' },
  ] });
  await screen(<JournalDetail />);
  await tap('정밀 궤적');
  expect(getCourseRoad).toHaveBeenCalledWith('SS1');
  expect(root.container.queryAll(node => node.props.strokeDasharray)).toHaveLength(2);
  const chart = root.container.queryAll(node => String(node.props.accessibilityLabel).startsWith('거리별 속도 그래프'))[0];
  expect(chart.props.accessibilityLabel).toMatch(/신호 끊김 1곳, 자료상 제한속도 시속 60에서 70$/);
  expect(root.container.queryAll(node => node.children.includes('점선은 도로 자료(표준노드링크)의 제한속도예요. 현장 표지판이 우선이에요.'))).toHaveLength(1);
  getCourseRoad.mockReturnValue(null);
});

it('explains where the review comes from when the drive kept only a summary', async () => {
  await start();
  await finish();
  await screen(<JournalDetail />);
  expect(root.container.queryAll(node => node.children.includes(
    "구간별 시간과 속도는 '정밀 궤적 보관'을 켜고 달린 일지에서 볼 수 있어요."))).toHaveLength(1);
});

it('uses the vehicle from the saved drive on its visit ticket', async () => {
  await start();
  await finish();
  await setSessionVehicle(id, { id: 'v1', name: 'MX-5', kind: 'roadster' });
  await screen(<JournalDetail />);
  expect(all('미시령 옛길, 첫 일지, MX-5').length).toBeGreaterThan(0);
  expect(all('확인된 구간 합계, 31분 12초').length).toBeGreaterThan(0);
});
