import { Redirect } from 'expo-router';

/** Legacy links and notification fallbacks share the map's live radius and filters. */
export default function Nearby() {
  return <Redirect href={{ pathname: '/explore', params: { type: 'winding', view: 'list' } }} />;
}
