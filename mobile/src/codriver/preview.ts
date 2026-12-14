import example from '../../../_source/RallyRoadbook_v2.1/data/pacenotes-demo.json';

export type Lead = keyof typeof example.policy.leadSeconds;
export type Output = 'off' | 'visual' | 'voice_visual';
export type NotePreferences = { output: Output; lead: Lead };
export const demos = example.profiles.filter(p => example.source === 'demo' && !example.productionEligible
  && p.approval === 'demo_only' && !p.liveEligible);

// The design kit uses a synthetic 10 m/s exercise. No coordinates or observations enter this module.
export function demoCue(profile: number, index: number, lead: Lead) {
  const { policy } = example;
  const notes = demos[profile].notes;
  const current = notes[index];
  const meters = Math.max(policy.minLeadM, Math.min(policy.maxLeadM, policy.leadSeconds[lead] * 10));
  const next = notes[index + 1];
  const gap = next ? next.startM - current.endM : Infinity;
  const linked = next && next.featureId === current.chainNext && gap >= policy.minChainGapM && gap <= policy.maxChainGapM;
  return {
    meters, turn: current.turn, label: current.shortKo,
    text: `약 ${meters}미터 앞, ${current.spokenKo}${linked ? ' 이어서 ' + next.spokenKo : ''}`,
  };
}
