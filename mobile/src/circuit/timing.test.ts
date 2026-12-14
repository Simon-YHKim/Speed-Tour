import { expect, it } from '@jest/globals';

import { crossings, sessionReductions, timeToleranceMs } from '../../../_source/RallyRoadbook_v2.1/tests/timing-fixtures.json';
import { GateDetector, LapRecorder } from './timing';

it.each(crossings)('finite gate: $id', ({ samples, context, expected }) => {
  const gate = new GateDetector(context.layoutId);
  let result = gate.reset();
  for (const sample of samples) {
    result = gate.accept(sample, context);
    if (result.code !== 'UNCONFIRMED') break;
  }
  expect(result.code).toBe(expected.code);
  if ('crossingMonoMs' in expected) {
    expect(Math.abs(result.at! - expected.crossingMonoMs!)).toBeLessThanOrEqual(timeToleranceMs);
  }
});

it.each(sessionReductions)('lap integrity: $id', ({ events, source, gateStatus, expected }) => {
  const recorder = new LapRecorder(source, gateStatus);
  events.forEach(event => recorder.apply(event));
  expect(recorder.result()).toEqual(expected);
});
