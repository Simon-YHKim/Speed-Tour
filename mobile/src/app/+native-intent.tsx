import { createURL } from 'expo-linking';
import { nearbyPath } from '@/domain/proximity/response';
import { getWindingCourse } from '@/data/winding';

export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  // Router supplies its root URL on a normal launch from the home screen.
  if (initial && (path === '/' || path === createURL('/'))) return '/';
  return nearbyPath(path, id => !!getWindingCourse(id)?.alert);
}
