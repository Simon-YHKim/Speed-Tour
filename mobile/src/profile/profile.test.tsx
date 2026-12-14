import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Storage } from 'expo-sqlite/kv-store';
import { act } from 'react';
import { createRoot } from 'test-renderer';

import DriverCardScreen from '@/app/profile';
import { listJournals } from '@/storage/journal';

import { driverStats } from './stats';
import {
  bindSessionVehicle, clearSessionVehicle, detailNumber, emptyDetails, parseProfile, readProfile, readSessionVehicle,
  updateProfile, vehicleDetailLine, vehicleSpec,
} from './store';

const mockMemory = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({ Storage: {
  getItemAsync: jest.fn(async (key: string) => mockMemory.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => { mockMemory.set(key, value); }),
  removeItemAsync: jest.fn(async (key: string) => mockMemory.delete(key)),
} }));
jest.mock('@/storage/journal', () => ({ listJournals: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useFocusEffect: (effect: () => void) => jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const journals = listJournals as jest.MockedFunction<typeof listJournals>;
beforeEach(() => {
  mockMemory.clear();
  jest.clearAllMocks();
  journals.mockResolvedValue([]);
});

describe('driver card store', () => {
  it('keeps both changes when two saves overlap (Gemini Carbon review)', async () => {
    const car = { id: 'v1', name: '스위프트', kind: 'hatchback' as const, drive: 'FF' as const, gearbox: 'MT' as const,
      fuel: 'gasoline' as const, details: emptyDetails() };
    await Promise.all([
      updateProfile(p => ({ ...p, nickname: '레인' })),
      updateProfile(p => ({ ...p, vehicles: [...p.vehicles, car], primaryId: car.id })),
    ]);
    expect(await readProfile()).toEqual({ nickname: '레인', vehicles: [car], primaryId: 'v1' });
  });

  it('clears a journal car even when the clear is asked for while binding is still running', async () => {
    await updateProfile(p => ({ ...p, vehicles: [{ id: 'v1', name: 'MX-5', kind: 'roadster', drive: 'FR', gearbox: 'MT',
      fuel: null, details: emptyDetails() }], primaryId: 'v1' }));
    await Promise.all([bindSessionVehicle('s1'), clearSessionVehicle('s1')]);
    expect(await readSessionVehicle('s1')).toBeNull();
  });

  it('reads a damaged or foreign value as an empty card', () => {
    expect(parseProfile(null)).toEqual({ nickname: '', vehicles: [], primaryId: null });
    expect(parseProfile('{not json')).toEqual({ nickname: '', vehicles: [], primaryId: null });
    const parsed = parseProfile(JSON.stringify({
      nickname: '  아주 긴 드라이버 이름이 열여섯 글자를 넘어요  ',
      vehicles: [
        { id: 'a', name: '바이크', kind: 'motorcycle', drive: 'FR', gearbox: 'MT' },
        { id: 'b', name: '', kind: 'coupe' },
        { id: 'c', name: '왜건', kind: 'truck' },
      ],
      primaryId: 'gone',
    }));
    expect(parsed.nickname).toHaveLength(16);
    // Unknown types and empty names are dropped; a motorcycle has no drivetrain; the primary falls back.
    expect(parsed.vehicles).toEqual([{ id: 'a', name: '바이크', kind: 'motorcycle', drive: null, gearbox: 'MT',
      fuel: null, details: emptyDetails() }]);
    expect(parsed.primaryId).toBe('a');
    expect(vehicleSpec(parsed.vehicles[0])).toBe('모터사이클 · 수동');
  });

  it('keeps fuel and the spec sheet, and drops values that cannot be right', () => {
    const [ev, hydrogen] = parseProfile(JSON.stringify({ vehicles: [
      { id: 'e', name: '아이오닉 5 N', kind: 'suv', fuel: 'electric', details: {
        maker: ' 현대 ', model: '아이오닉 5 N', year: 2024, displacementCc: 1998, batteryKwh: '84', powerHp: '650',
        torqueKgfm: 78.46, weightKg: '2,200', tires: '275/35R21', note: 'x'.repeat(300) } },
      { id: 'h', name: '넥쏘', kind: 'suv', fuel: 'hydrogen', details: { year: 1800, powerHp: -5, weightKg: 'heavy' } },
    ] })).vehicles;
    // An electric car has no engine, so a stray displacement is dropped; torque keeps one decimal.
    expect(ev.details).toEqual({ maker: '현대', model: '아이오닉 5 N', year: 2024, displacementCc: null, batteryKwh: 84,
      powerHp: 650, torqueKgfm: 78.5, weightKg: 2200, tires: '275/35R21', note: 'x'.repeat(200) });
    expect(vehicleSpec(ev)).toBe('SUV · 전기');
    expect(vehicleDetailLine(ev)).toBe('현대 아이오닉 5 N · 2024년 · 84kWh · 650마력 · 78.5kgf·m · 2,200kg · 275/35R21');
    expect(hydrogen.details).toEqual(emptyDetails());
    expect(vehicleDetailLine(hydrogen)).toBe('');
    expect(detailNumber('year', '')).toBeNull();
    expect(detailNumber('torqueKgfm', '0.04')).toBeNull();
  });

  it('copies the main car onto a new journal once and keeps it after the car changes', async () => {
    await bindSessionVehicle('s1');
    expect(await readSessionVehicle('s1')).toBeNull();
    mockMemory.set('profile.v1', JSON.stringify({ nickname: '', primaryId: 'a',
      vehicles: [{ id: 'a', name: '주말 쿠페', kind: 'coupe', drive: 'FR', gearbox: 'MT' }] }));
    await bindSessionVehicle('s2');
    mockMemory.set('profile.v1', JSON.stringify({ nickname: '', primaryId: 'b',
      vehicles: [{ id: 'b', name: '출퇴근 해치백', kind: 'hatchback' }] }));
    await bindSessionVehicle('s2');
    expect(await readSessionVehicle('s2')).toEqual({ id: 'a', name: '주말 쿠페', kind: 'coupe' });
  });

  it('counts distinct eligible courses, distance and time but no speed', () => {
    const stats = driverStats([
      { venue_id: 'SS1', distance_m: 5000, elapsed_ms: 600_000 },
      { venue_id: 'SS1', distance_m: 4000, elapsed_ms: 500_000 },
      { venue_id: 'SS20', distance_m: 1000, elapsed_ms: 100_000 },
    ], ['SS1', 'SS2']);
    expect(stats).toEqual({ journals: 3, courses: 1, eligible: 2, distanceM: 10_000, elapsedMs: 1_200_000 });
  });
});

describe('DRIVER CARD screen', () => {
  let root: ReturnType<typeof createRoot>;
  type Node = { props: Record<string, unknown>; children: unknown[] };
  const all = (label: string) => root.container.queryAll((n: Node) => n.props.accessibilityLabel === label);
  const byText = (value: string) => root.container.queryAll((n: Node) => n.children.includes(value));
  const card = () => root.container.queryAll((n: Node) => typeof n.props.accessibilityLabel === 'string' &&
    (n.props.accessibilityLabel as string).startsWith('드라이버 카드, '))[0]?.props.accessibilityLabel;
  const tap = (label: string) => act(async () => {
    (all(label).find(n => n.props.onClick)!.props.onClick as () => void)();
  });
  const type = (label: string, value: string) => act(async () => {
    (all(label).find(n => n.props.onChangeText)!.props.onChangeText as (v: string) => void)(value);
  });
  beforeEach(async () => {
    root = createRoot();
    await act(async () => root.render(<DriverCardScreen />));
  });
  afterEach(async () => { await act(async () => root.unmount()); });

  it('registers cars, picks the main one and names the driver', async () => {
    expect(byText('차량 없이도 일지를 남길 수 있어요.')).toHaveLength(1);
    expect(card()).toBe('드라이버 카드, 이름 없는 드라이버, 등록한 차량 없음, 일지 0개, 고갯길 0/50곳, 관측 거리 0 m, 주행 시간 —');
    await tap('차량 추가');
    expect(all('차량 저장').find(n => n.props.onClick)!.props.accessibilityState).toMatchObject({ disabled: true });
    await type('차량 이름, 필수', '주말 쿠페');
    await tap('쿠페');
    await tap('FR');
    await tap('수동');
    await tap('경유');
    await tap('세부 제원');
    await type('제조사', '토요타');
    await type('최고출력 (마력)', '2000000');
    expect(byText('1~2000 사이로 넣어 주세요.')).toHaveLength(1);
    expect(all('차량 저장').find(n => n.props.onClick)!.props.accessibilityState).toMatchObject({ disabled: true });
    await type('최고출력 (마력)', '231');
    await tap('차량 저장');
    expect(card()).toContain('주 차량 주말 쿠페, 쿠페 · FR · 수동 · 경유');
    expect(all('주말 쿠페, 쿠페 · FR · 수동 · 경유, 토요타 · 231마력, 주 차량, 일지 0개')).toHaveLength(1);

    await tap('차량 추가');
    await type('차량 이름, 필수', '동네 바이크');
    await tap('모터사이클');
    expect(byText('구동 방식')).toHaveLength(0);
    await tap('차량 저장');
    expect(card()).toContain('주 차량 주말 쿠페');
    await tap('주 차량으로');
    expect(card()).toContain('주 차량 동네 바이크, 모터사이클');
    expect(byText('주 차량을 바꾸면 다음 일지부터 적용돼요.')).toHaveLength(1);

    await type('드라이버 이름', '레인');
    await tap('이름 저장');
    expect(card()).toMatch(/^드라이버 카드, 레인, /);
    expect(JSON.parse(mockMemory.get('profile.v1')!)).toMatchObject({ nickname: '레인', vehicles: [{ name: '주말 쿠페' }, { name: '동네 바이크' }] });
    expect(Storage.setItemAsync).toHaveBeenCalled();
  });

  it('asks before removing a car and moves the main car to the next one', async () => {
    mockMemory.set('profile.v1', JSON.stringify({ nickname: '', primaryId: 'a', vehicles: [
      { id: 'a', name: '주말 쿠페', kind: 'coupe' }, { id: 'b', name: '출퇴근 해치백', kind: 'hatchback' }] }));
    await act(async () => root.render(<DriverCardScreen key="again" />));
    const removeFirst = () => act(async () => {
      (all('차량 삭제').find(n => n.props.onClick)!.props.onClick as () => void)();
    });
    await removeFirst();
    await tap('차량 삭제 확인');
    expect(card()).toContain('주 차량 출퇴근 해치백');
    expect(JSON.parse(mockMemory.get('profile.v1')!).vehicles).toHaveLength(1);
  });
});
