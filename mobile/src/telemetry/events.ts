// Only the fields below may leave the app. Never include coordinates, distances, speeds,
// drive times, journal notes, device identifiers, or free text. courseId is a public catalog ID.
import { getWindingCourse } from '@/data/winding';
import type { DisplayKey } from '@/storage/proximity';

const screens = {
  '/': 'start', '/explore': 'explore', '/saved': 'saved', '/records': 'records',
  '/settings': 'settings', '/nearby': 'nearby', '/permissions': 'permissions',
  '/recovery': 'recovery', '/search': 'search', '/sources': 'sources',
  '/winding': 'winding', '/drive': 'drive', '/drive/rest': 'drive_rest',
} as const;

const dynamicScreens = [
  [/^\/guide\/[^/]+$/, 'guide'], [/^\/venue\/[^/]+$/, 'venue'],
  [/^\/journal\/[^/]+$/, 'journal'], [/^\/drive\/result\/[^/]+$/, 'drive_result'],
  [/^\/winding\/[^/]+$/, 'course'], [/^\/winding\/[^/]+\/briefing$/, 'course_briefing'],
  [/^\/winding\/[^/]+\/ready$/, 'course_ready'],
] as const;

type Screen = (typeof screens)[keyof typeof screens] | (typeof dynamicScreens)[number][1];
type CourseId = string & { readonly __publicCourseId: unique symbol };
type SettingKey = DisplayKey | 'trace_enabled' | 'near_enabled' | 'radius_m' | 'analytics' | 'ads';

type Event<Kind extends string, Params> = { name: Kind; params: Params };

export type TelemetryEvent =
  | Event<'screen_view', { screen: Screen }>
  | Event<'nearby_alert_opened', { source: 'notification' | 'link' }>
  | Event<'course_viewed', { courseId: CourseId }>
  | Event<'course_saved', { courseId: CourseId }>
  | Event<'destination_set', { courseId: CourseId }>
  | Event<'drive_journal_started', Record<string, never>>
  | Event<'drive_journal_saved', { outcome: 'arrived' | 'ended' | 'partial' }>
  | Event<'setting_changed', { key: SettingKey }>;

export function publicCourseId(id: string): CourseId | undefined {
  return getWindingCourse(id) ? id as CourseId : undefined;
}

export function screenForPath(pathname: string): Screen | undefined {
  if (Object.hasOwn(screens, pathname)) return screens[pathname as keyof typeof screens];
  return dynamicScreens.find(([pattern]) => pattern.test(pathname))?.[1];
}

// Rebuild payloads so structurally compatible objects cannot forward extra fields.
export function catalogEvent({ name, params }: TelemetryEvent): TelemetryEvent {
  switch (name) {
    case 'screen_view': return { name, params: { screen: params.screen } };
    case 'course_viewed':
    case 'course_saved':
    case 'destination_set': return { name, params: { courseId: params.courseId } };
    case 'nearby_alert_opened': return { name, params: { source: params.source } };
    case 'drive_journal_started': return { name, params: {} };
    case 'drive_journal_saved': return { name, params: { outcome: params.outcome } };
    case 'setting_changed': return { name, params: { key: params.key } };
  }
}
