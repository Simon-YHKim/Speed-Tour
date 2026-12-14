import { expect, it } from '@jest/globals';

import { demoCue, demos } from './preview';

it('uses one demo note for the displayed turn and spoken words, without leaking into live mode', () => {
  expect(demos.map(p => p.liveEligible)).toEqual([false, false, false]);
  const first = demoCue(0, 0, 'normal');
  expect(first.meters).toBe(60);
  expect(first.turn).toBe('right');
  expect(first.text).toContain('이어서 왼쪽');
  expect(demoCue(1, 0, 'early').text).toContain('이어서 왼쪽으로 크게');
  expect(demoCue(2, 0, 'late').text).toContain('3번 코너');
  expect(demoCue(2, 0, 'late').text).not.toContain('이어서');
  expect(demoCue(1, 0, 'early').meters).toBe(90);
  expect(demoCue(1, 0, 'late').meters).toBe(40);
});
