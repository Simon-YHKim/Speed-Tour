export type Source = 'kr' | 'id';

export const sourceLabels: Record<string, string | undefined> = { kr: '국내', id: '이니셜 D' };

type Filters = {
  sources: readonly Source[];
  savedOnly: boolean;
  gpsOnly: boolean;
};

type SearchState = { query: string; filters: Filters };
type SearchAction =
  | { type: 'query'; query: string }
  | { type: 'source'; source: Source }
  | { type: 'toggle'; filter: 'savedOnly' | 'gpsOnly' }
  | { type: 'resetFilters' };

export const initialSearch: SearchState = {
  query: '', filters: { sources: [], savedOnly: false, gpsOnly: false },
};

export function searchReducer(state: SearchState, action: SearchAction): SearchState {
  const { filters } = state;
  switch (action.type) {
    case 'query': return { ...state, query: action.query };
    case 'resetFilters': return { ...state, filters: initialSearch.filters };
    case 'source': {
      const { source } = action;
      const sources = filters.sources.includes(source)
        ? filters.sources.filter((tag) => tag !== source)
        : [...filters.sources, source];
      return { ...state, filters: { ...filters, sources } };
    }
    case 'toggle':
      return { ...state, filters: { ...filters, [action.filter]: !filters[action.filter] } };
  }
}

type Searchable = {
  id: string;
  name: string;
  region: string;
  summary: string;
  sourceTags: readonly string[];
  eligibility: string;
};

const normalize = (value: string) => value.normalize('NFC').toLowerCase().replace(/\s+/g, '');

export function hasFilters({ sources, savedOnly, gpsOnly }: Filters) {
  return sources.length > 0 || savedOnly || gpsOnly;
}

export function filterCourses<T extends Searchable>(catalog: readonly T[], state: SearchState, saved: ReadonlySet<string>) {
  const query = normalize(state.query);
  const { sources, savedOnly, gpsOnly } = state.filters;
  const textMatches = query ? catalog.filter(({ name, region, summary }) =>
    [name, region, summary].some((field) => normalize(field).includes(query)),
  ) : catalog;
  const courses = textMatches.filter((course) =>
    (!sources.length || sources.some((source) => course.sourceTags.includes(source))) &&
    (!savedOnly || saved.has(course.id)) &&
    (!gpsOnly || course.eligibility === 'hud_candidate'),
  );

  if (!query && !hasFilters(state.filters)) return { status: 'initial', courses } as const;
  if (courses.length) return { status: 'results', courses } as const;
  return { status: textMatches.length ? 'no-filter-matches' : 'no-matches', courses } as const;
}
