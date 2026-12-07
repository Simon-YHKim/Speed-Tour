import { filterCourses, initialSearch, searchReducer } from './winding';

const courses = [
  { id: 'pass', name: '미시령 옛길', region: '강원 인제', summary: 'East Ridge', sourceTags: ['kr', 'id'], eligibility: 'hud_candidate' },
  { id: 'trail', name: '고갯길', region: '강원 인제', summary: '미시령 방향', sourceTags: ['kr'], eligibility: 'browse_only' },
  { id: 'jp', name: '아키나산', region: '군마', summary: '', sourceTags: ['id'], eligibility: 'hud_candidate' },
];

const saved = new Set(['pass', 'trail']);

it.each([
  [' 미 시령 ', ['pass', 'trail']],
  ['미시령', ['pass', 'trail']],
  ['강 원\t인제', ['pass', 'trail']],
  ['EAST ridge', ['pass']],
  ['키나', ['jp']],
] as const)('matches normalized substrings in course names, regions and summaries (%s)', (query, ids) => {
  const result = filterCourses(courses, { ...initialSearch, query }, saved);
  expect(result.courses.map(({ id }) => id)).toEqual(ids);
});

it('combines source, saved and GPS filters without duplicating a course with both sources', () => {
  const filters = { sources: ['kr', 'id'] as const, savedOnly: true, gpsOnly: true };
  const result = filterCourses(courses, { query: '인제', filters }, saved);
  expect(result).toEqual({ status: 'results', courses: [courses[0]] });
  expect(filterCourses(courses, { query: '', filters: { ...filters, savedOnly: false } }, saved).courses)
    .toEqual([courses[0], courses[2]]);
});

it('clears filters while preserving the exact search input', () => {
  const state = { query: ' 미시령 ', filters: { sources: ['id'] as const, savedOnly: true, gpsOnly: true } };
  const reset = searchReducer(state, { type: 'resetFilters' });
  expect(reset).toEqual({ query: state.query, filters: initialSearch.filters });
  expect(filterCourses(courses, reset, saved).courses).toEqual(courses.slice(0, 2));
});

it('distinguishes the initial catalog from search and filter misses', () => {
  expect(filterCourses(courses, initialSearch, saved)).toEqual({ status: 'initial', courses });
  expect(filterCourses(courses, { ...initialSearch, query: '입력 없음' }, saved).status).toBe('no-matches');
  expect(filterCourses(courses, {
    query: '군마', filters: { ...initialSearch.filters, savedOnly: true },
  }, saved).status).toBe('no-filter-matches');
});
