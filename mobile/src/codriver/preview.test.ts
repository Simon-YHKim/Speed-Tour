import { expect, it } from '@jest/globals';

import { demoCue, demos } from './preview';

it('keeps the preview synthetic and pairs only the linked turns in the selected direction', () => {
  expect(demos.map(p => p.liveEligible)).toEqual([false, false, false]);
  expect(demoCue(0, 0, 'normal')).toMatchObject({
    meters: 60, turn: 'right', label: '큰 오른쪽 굽이',
    next: { turn: 'left', label: '왼쪽 굽이' },
    text: '60미터. 오른쪽 크게, 이어서 왼쪽.',
    speech: '육십 미터. 오른쪽 크게, 이어서 왼쪽.',
  });
  expect(demoCue(1, 0, 'early')).toMatchObject({
    meters: 90, turn: 'right', label: '오른쪽 굽이',
    next: { turn: 'left', label: '큰 왼쪽 굽이' },
    text: '90미터. 오른쪽, 이어서 왼쪽 크게.',
    speech: '구십 미터. 오른쪽, 이어서 왼쪽 크게.',
  });
});

it('ends the call at the last bend and keeps numbered track turns separate', () => {
  expect(demoCue(0, 1, 'normal')).toMatchObject({ next: null, text: '60미터. 왼쪽 굽이.' });
  expect(demoCue(1, 1, 'late')).toMatchObject({ next: null, meters: 40, text: '40미터. 왼쪽 크게.' });
  expect(demoCue(2, 0, 'late')).toMatchObject({
    next: null, text: '40미터. 3번 코너, 오른쪽 헤어핀.', speech: '사십 미터. 삼 번 코너, 오른쪽 헤어핀.',
  });
  expect(demoCue(2, 1, 'normal')).toMatchObject({
    next: null, text: '60미터. 4번 코너, 왼쪽 굽이.', speech: '육십 미터. 사 번 코너, 왼쪽 굽이.',
  });
});

it('retains the original long version for comparison without changing the two turns', () => {
  const full = demoCue(0, 0, 'normal', 'full');
  expect(full.text).toBe('약 60미터 앞, 오른쪽으로 크게 굽습니다. 이어서 왼쪽 굽이입니다.');
  expect(full.speech).toBe('약 육십 미터 앞, 오른쪽으로 크게 굽습니다. 이어서 왼쪽 굽이입니다.');
  expect(full.next).toEqual(demoCue(0, 0, 'normal').next);
});

it('connects a pair, separates a hairpin from its number, and leaves full sentences neutral', () => {
  const pair = demoCue(0, 0, 'normal');
  expect(pair.rhythm.speech).toBe('육십 미터, 오른쪽 크게, 이어서 왼쪽.');
  expect(demoCue(1, 0, 'early').rhythm.speech).toBe('구십 미터, 오른쪽, 이어서 왼쪽 크게.');
  const single = demoCue(0, 1, 'normal');
  expect(single.rhythm.speech).toBe(single.speech);
  expect(pair.rhythm.rate).toBeGreaterThan(single.rhythm.rate);
  const track = demoCue(2, 0, 'late');
  expect(track.rhythm.speech).toBe('사십 미터, 삼 번 코너. 오른쪽 헤어핀.');
  expect(track.rhythm.rate).toBeLessThan(pair.rhythm.rate);
  const full = demoCue(0, 0, 'normal', 'full');
  expect(full.rhythm).toEqual({ speech: full.speech, rate: 1, pitch: 1 });
});

it('preserves every spoken word in all six notes at every lead time', () => {
  for (const [profile, demo] of demos.entries()) {
    for (const index of demo.notes.keys()) {
      for (const lead of ['late', 'normal', 'early'] as const) {
        const cue = demoCue(profile, index, lead);
        expect(cue.rhythm.speech.replace(/[,.]/g, '')).toBe(cue.speech.replace(/[,.]/g, ''));
      }
    }
  }
});
