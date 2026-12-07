import tokens from '../../_source/RallyRoadbook_v2.1/design/tokens.json';

/** Kit colors (ink, paper, circuit, winding, shared, disabled) and surfaces (base, topRail, panel, line, mutedText). */
export const color = { ...tokens.colors, ...tokens.surface };

const [xs, sm, md, lg, xl, xxl, xxxl] = tokens.spacing;
export const space = { xs, sm, md, lg, xl, xxl, xxxl };

export const font = {
  /** Roadbook Relay Oblique: digits, A–Z, k·m·h and a few symbols only. Korean uses the system font. */
  display: 'RoadbookRelay',
  body: tokens.font.bodySize,
  secondary: tokens.font.secondarySize,
  title: tokens.font.titleSize,
};

export const minTarget = tokens.minTarget.android;
