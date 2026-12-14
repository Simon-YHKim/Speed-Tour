// Metro reads the original kit in place. Season Mosaic artwork and type are separate assets.
export { kit } from '../../_source/RallyRoadbook_v2.1/assets/kit/registry';
export type { KitAssetId } from '../../_source/RallyRoadbook_v2.1/assets/kit/registry';

export const art = {
  garage: require('../../_source/RallyRoadbook_v2.1/assets/art/garage-card.webp'),
  pitStraight: require('../../_source/RallyRoadbook_v2.1/assets/art/pit-straight.webp'),
  mountainPass: require('../../_source/RallyRoadbook_v2.1/assets/art/mountain-pass.webp'),
};

export const fonts = {
  SpeedDisplay: require('../assets/mosaic/BarlowCondensed-Bold.ttf'),
};
