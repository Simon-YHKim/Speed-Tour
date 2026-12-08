import type { SunPhase, SunState } from './index';

/** 24-hour local clock, e.g. 17:13. */
export function localClock(ms: number) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Time left in whole minutes, rounded up: '23분', '1시간 12분'. */
export function timeLeft(ms: number) {
  const total = Math.max(1, Math.ceil(ms / 60_000));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? (m ? `${h}시간 ${m}분` : `${h}시간`) : `${m}분`;
}

/**
 * One line about the sun for a course card. Facts only (computed on the device); null when the
 * sun has no event in the next 36 hours (polar day or night).
 * Wording drafted by Gemini Neon (KOREAN_PROSE) and checked against the computed events.
 */
export function sunLine(state: SunState, now: number, clock: (ms: number) => string = localClock) {
  const next = state.next;
  if (!next) return null;
  // Worded by the event that ends the phase, so a polar turn-around still reads correctly.
  switch (next.kind) {
    case 'goldenStart':
      // Only tonight's sunset: near the Arctic Circle the next one can be a day later.
      return state.sunset !== null && state.sunset - next.at < 12 * 3_600_000
        ? `${clock(next.at)}부터 노을빛, 일몰은 ${clock(state.sunset)}이에요`
        : `${clock(next.at)}부터 노을빛이에요`;
    case 'sunset':
      return `지금 노을빛 시간이에요 · 일몰까지 ${timeLeft(next.at - now)}`;
    case 'dark':
      return `해가 졌어요 · 어두워지기까지 ${timeLeft(next.at - now)}`;
    case 'sunrise':
      return state.phase === 'night' ? `밤이에요 · 일출은 ${clock(next.at)}` : `새벽이에요 · 일출까지 ${timeLeft(next.at - now)}`;
    case 'goldenEnd':
      return `아침노을 시간이에요 · ${clock(next.at)}까지`;
  }
}

/** Which mountain-pass art fits the light right now. */
export type PassLight = 'dawn' | 'day' | 'sunset' | 'night';
export function passLight(phase: SunPhase | null): PassLight {
  switch (phase) {
    case 'dawn':
    case 'morningGolden':
      return 'dawn';
    case 'day':
      return 'day';
    case 'night':
      return 'night';
    default:
      // Golden hour and dusk, and the kit's own art when the phase is unknown.
      return 'sunset';
  }
}
