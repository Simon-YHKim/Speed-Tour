import example from '../../../_source/RallyRoadbook_v2.1/data/pacenotes-demo.json';

export type Lead = keyof typeof example.policy.leadSeconds;
export type Output = 'off' | 'visual' | 'voice_visual';
export type Phrasing = 'short' | 'full';
export type NotePreferences = { output: Output; lead: Lead };
export const demos = example.profiles.filter(p => example.source === 'demo' && !example.productionEligible
  && p.approval === 'demo_only' && !p.liveEligible);

type Note = typeof demos[number]['notes'][number];

function shortCall(note: Note, paired: boolean) {
  const side = note.turn === 'right' ? '오른쪽' : '왼쪽';
  if (note.cornerNo != null) {
    const shape = note.shape === 'hairpin' ? '헤어핀' : '굽이';
    return `${note.cornerNo}번 코너, ${side} ${shape}`;
  }
  if (note.shape === 'sweeping') return `${side} 크게`;
  return paired ? side : note.shortKo;
}

// Spell out the demo's distances and corner numbers so TTS engines agree on the units.
const readings: Record<string, string> = { 3: '삼', 4: '사', 40: '사십', 60: '육십', 90: '구십' };

// Keep a pair in one utterance. The local voice controls the exact pause length.
function delivery(speech: string, phrasing: Phrasing, paired: boolean, shape: string) {
  if (phrasing === 'full') return { speech, rate: 1, pitch: 1 };
  if (paired) return { speech: speech.replace('미터.', '미터,'), rate: 1.06, pitch: 1.02 };
  if (shape === 'hairpin') {
    return { speech: speech.replace('미터.', '미터,').replace('코너,', '코너.'), rate: 0.96, pitch: 1.04 };
  }
  return { speech, rate: 0.98, pitch: 0.98 };
}

// The design kit uses a synthetic 10 m/s exercise. No coordinates or observations enter this module.
export function demoCue(profile: number, index: number, lead: Lead, phrasing: Phrasing = 'short') {
  const { policy } = example;
  const notes = demos[profile].notes;
  const current = notes[index];
  const meters = Math.max(policy.minLeadM, Math.min(policy.maxLeadM, policy.leadSeconds[lead] * 10));
  const next = notes[index + 1];
  const gap = next ? next.startM - current.endM : Infinity;
  const linked = next && next.featureId === current.chainNext && gap >= policy.minChainGapM && gap <= policy.maxChainGapM;
  const text = phrasing === 'short'
    ? `${meters}미터. ${shortCall(current, linked)}${linked ? ', 이어서 ' + shortCall(next, true) : ''}.`
    : `약 ${meters}미터 앞, ${current.spokenKo}${linked ? ' 이어서 ' + next.spokenKo : ''}`;
  const speech = text.replace(/\d+(?=미터|번)/g, digits => (readings[digits] ?? digits) + ' ');
  return {
    meters, turn: current.turn, label: current.shortKo,
    next: linked ? { turn: next.turn, label: next.shortKo } : null,
    text, speech, rhythm: delivery(speech, phrasing, linked, current.shape),
  };
}
