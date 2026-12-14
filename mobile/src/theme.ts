import tokens from '../../_source/RallyRoadbook_v2.1/design/tokens.json';

// Season Mosaic uses the same gold for selection and primary actions in both modes.
export const color = {
  ...tokens.colors, ...tokens.surface,
  winding: tokens.colors.shared, circuit: tokens.colors.shared,
  panel: '#17232D', line: '#42505A', mutedText: '#B3BFC4',
};
export const mosaic = {
  road: require('../assets/mosaic/road.png'),
  garage: require('../assets/mosaic/garage.png'),
};

const [xs, sm, md, lg, xl, xxl, xxxl] = tokens.spacing;
export const space = { xs, sm, md, lg, xl, xxl, xxxl };

export const font = {
  display: 'SpeedDisplay',
  body: tokens.font.bodySize,
  secondary: tokens.font.secondarySize,
  title: tokens.font.titleSize,
};

export const minTarget = tokens.minTarget.android;
