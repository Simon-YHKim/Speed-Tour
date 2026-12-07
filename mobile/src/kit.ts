/**
 * The design kit in _source/ is the only copy of the app's vectors, art and type. Metro reads it in
 * place (Expo's on-demand filesystem, SDK 56+), so nothing from the kit is copied into mobile/.
 */
export { kit } from '../../_source/RallyRoadbook_v2.1/assets/kit/registry';
export type { KitAssetId } from '../../_source/RallyRoadbook_v2.1/assets/kit/registry';

export const art = {
  garage: require('../../_source/RallyRoadbook_v2.1/assets/art/garage-card.webp'),
  pitStraight: require('../../_source/RallyRoadbook_v2.1/assets/art/pit-straight.webp'),
  mountainPass: require('../../_source/RallyRoadbook_v2.1/assets/art/mountain-pass.webp'),
};

// Key name per assets/type/README.md. Controls must keep working if this font fails to load.
export const fonts = {
  RoadbookRelay: require('../../_source/RallyRoadbook_v2.1/assets/type/RoadbookRelay-Oblique.ttf'),
};
