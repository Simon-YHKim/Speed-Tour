import { limitRange, limitSteps } from './limits';

const road = {
  coverage: 0.95,
  links: [
    { from: 0, to: 0.3, maxKmh: 60, linkId: 'a' },
    { from: 0.3, to: 0.5, maxKmh: 60, linkId: 'b' },
    { from: 0.5, to: 0.7, maxKmh: null, linkId: 'c' },
    { from: 0.7, to: 1, maxKmh: 80, linkId: 'd' },
  ],
};

describe('speed limits', () => {
  it('merges neighbouring links with one limit and leaves unknown stretches out', () => {
    expect(limitSteps(road, 10_000)).toEqual([
      { fromM: 0, toM: 5000, kmh: 60 },
      { fromM: 7000, toM: 10_000, kmh: 80 },
    ]);
  });

  it('reads the course backwards for a B to A journal', () => {
    const steps = limitSteps(road, 10_000, true)!;
    expect(steps.map(step => step.kmh)).toEqual([80, 60]);
    expect(steps[0].toM).toBeCloseTo(3000);
    expect(steps[1].fromM).toBeCloseTo(5000);
    expect(steps[1].toM).toBeCloseTo(10_000);
  });

  it('shows nothing when too little of the course matched the road data', () => {
    expect(limitSteps({ ...road, coverage: 0.6 }, 10_000)).toBeNull();
    expect(limitRange({ ...road, coverage: 0.6 })).toBeNull();
    expect(limitSteps(null, 10_000)).toBeNull();
  });

  it('summarises the range', () => {
    expect(limitRange(road)).toEqual({ min: 60, max: 80 });
  });
});
