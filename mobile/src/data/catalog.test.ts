import winding from './generated/winding.json';
import { summarizeCatalog } from './catalog';

describe('summarizeCatalog', () => {
  it('counts eligibility, thin endpoints and sources', () => {
    const summary = summarizeCatalog([
      { eligibility: 'hud_candidate', entry: {}, exit: {}, sourceTags: ['kr'] },
      { eligibility: 'browse_only', entry: null, exit: {}, sourceTags: ['id', 'kr'] },
    ]);
    expect(summary).toEqual({ total: 2, hudCandidates: 1, browseOnly: 1, missingEndpoints: 1, bySource: { kr: 2, id: 1 } });
  });

  it('matches the bundled catalog', () => {
    const summary = summarizeCatalog(winding.venues);
    expect(summary.total).toBe(54);
    expect(summary.hudCandidates + summary.browseOnly).toBe(54);
    expect(summary.bySource).toEqual({ kr: 35, id: 19 });
  });
});
