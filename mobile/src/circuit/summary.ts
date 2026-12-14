import { catalog } from '@/archive/catalog';

export function trackName(venueId: string | null, layoutId: string | null) {
  const venue = catalog.find(item => item.id === venueId);
  const name = venue?.name ?? venueId ?? '서킷';
  const layout = venue?.views.find(view => view.key === layoutId)?.label.replace(/\s*·\s*[\d.]+\s*km$/i, '');
  return layout ? name + ' · ' + layout : name;
}

export function lapTime(ms: number | null) {
  if (ms === null) return '—';
  const t = Math.round(ms / 100);
  return Math.floor(t / 600) + ':' + String(Math.floor(t / 10) % 60).padStart(2, '0') + '.' + t % 10;
}

export const reasons: Record<string, string> = {
  REFERENCE: 'GPS 참고 기록', INVALID_LAYOUT: '경로·분기 확인 부족', INTERRUPTED: '신호 또는 기록 중단',
  PARTIAL: '미완료', IN_LAP: '피트 진입 랩', POOR_FIX: '위치 오차', GAP: 'GPS 신호 공백', CLOCK_BREAK: '시간축 변경',
};
