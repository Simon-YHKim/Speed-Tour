import { router } from 'expo-router';
import { useMemo, useReducer, useState } from 'react';
import { FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getCircuitAccess } from '@/data/alerts';
import { catalog, catalogTotals, filterCatalog, trackFor } from '@/archive/catalog';
import { windingCourses } from '@/data/winding';
import { filterCourses, hasFilters, initialSearch, searchReducer, sourceLabels } from '@/search/winding';
import { useSaved } from '@/storage/useSaved';
import { color, font, minTarget, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { CatalogCourseRow } from '@/ui/CatalogCourseRow';
import { CatalogOption } from '@/ui/CatalogOption';
import { SavedFeedback } from '@/ui/SavedFeedback';
import { Screen, SectionTitle, Title } from '@/ui/Screen';

export default function Search() {
  const insets = useSafeAreaInsets();
  const [search, dispatch] = useReducer(searchReducer, initialSearch);
  const [expanded, setExpanded] = useState(false);
  const saved = useSaved();
  const { filters, query } = search;
  const result = useMemo(() => filterCourses(windingCourses, search, saved.savedIds), [search, saved.savedIds]);
  const filtered = hasFilters(filters);
  const archiveQuery = query.trim();
  const archiveCount = useMemo(() => archiveQuery ? filterCatalog('all', archiveQuery).length : catalog.length, [archiveQuery]);
  const archiveMatch = !!archiveQuery && archiveCount > 0;
  const [showAllCircuits, setShowAllCircuits] = useState(false);
  const circuits = useMemo(() => {
    if (!query.trim() && !hasFilters(filters)) return [];
    return filterCatalog('circuit', query).filter(venue =>
      (!filters.sources.length || (filters.sources.includes('kr') && venue.country === '한국') ||
        (filters.sources.includes('id') && venue.tags.includes('id'))) &&
      (!filters.gpsOnly || venue.views.some(view => !!trackFor(venue.id, view.key))) &&
      (!filters.savedOnly || saved.savedIds.has(venue.id)));
  }, [query, filters, saved.savedIds]);
  const waitingForSaved = filters.savedOnly && saved.status !== 'ready';

  return (
    <Screen title="검색" onBack={() => router.canGoBack() ? router.back() : router.navigate('/explore')}>
      <FlatList
        data={waitingForSaved ? [] : result.courses}
        keyExtractor={({ id }) => id}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.list}
        ListHeaderComponent={<>
          <SectionTitle>FIND A PLACE</SectionTitle>
          <Title>지도 장소 찾기</Title>
          <View style={styles.header}>
            <TextInput
              value={query}
              onChangeText={(value) => dispatch({ type: 'query', query: value })}
              placeholder="미시령, 인제, 아키나 등"
              placeholderTextColor={color.mutedText}
              accessibilityLabel="코스명, 지역, 설명 검색"
              accessibilityState={{ disabled: false }}
              autoCapitalize="none"
              returnKeyType="search"
              style={styles.input}
            />
            <Text style={styles.caption}>전체 자료에는 검색어만 적용돼요.</Text>
            <CatalogOption label={archiveQuery ? `전체 아카이브에서 검색 · ${archiveCount}개` : `전체 아카이브 · ${catalog.length}개 항목`}
              onPress={() => router.push({ pathname: '/archive', params: { query: archiveQuery } })} />
            <Text style={styles.groupLabel}>{`와인딩 ${windingCourses.length}곳 · 서킷 ${catalogTotals.circuit}곳 · 반경 제한 없음`}</Text>
            <View style={styles.options}>
              <CatalogOption label={expanded ? '필터 접기' : filtered ? '필터 열기 · 적용 중' : '필터 열기'}
                expanded={expanded} onPress={() => setExpanded(!expanded)} />
              {filtered && <CatalogOption label="필터 초기화" onPress={() => dispatch({ type: 'resetFilters' })} />}
            </View>
            {expanded && (
              <View style={styles.filters}>
                <Text style={styles.groupLabel}>분류</Text>
                <View style={styles.options}>
                  <Text style={styles.category} accessibilityLabel="현재 분류, 와인딩">와인딩</Text>
                  <CatalogOption label="전체 자료 · 서킷" onPress={() => router.push({ pathname: '/archive', params: { filter: 'circuit', query: archiveQuery } })} />
                </View>
                <Text style={styles.groupLabel}>출처</Text>
                <View style={styles.options}>
                  <CatalogOption label="국내" selected={filters.sources.includes('kr')}
                    onPress={() => dispatch({ type: 'source', source: 'kr' })} />
                  <CatalogOption label="이니셜 D" selected={filters.sources.includes('id')}
                    onPress={() => dispatch({ type: 'source', source: 'id' })} />
                  <CatalogOption label="전체 자료 · 그란 투리스모" onPress={() => router.push({ pathname: '/archive', params: { filter: 'gt', query: archiveQuery } })} />
                  <CatalogOption label="전체 자료 · F1" onPress={() => router.push({ pathname: '/archive', params: { filter: 'f1', query: archiveQuery } })} />
                </View>
                <Text style={styles.groupLabel}>이용 조건</Text>
                <View style={styles.options}>
                  <CatalogOption label="저장됨" selected={filters.savedOnly} disabled={saved.status !== 'ready'}
                    onPress={() => dispatch({ type: 'toggle', filter: 'savedOnly' })} />
                  <CatalogOption label="현장 GPS 가능" selected={filters.gpsOnly}
                    onPress={() => dispatch({ type: 'toggle', filter: 'gpsOnly' })} />
                </View>
              </View>
            )}
            {!waitingForSaved && circuits.length > 0 && <>
              <Text style={styles.groupLabel}>서킷 · {circuits.length}곳</Text>
              {circuits.slice(0, showAllCircuits ? circuits.length : 5).map(venue => <CatalogCourseRow circuit key={venue.id} id={venue.id} name={venue.name}
                detail={venue.country + (getCircuitAccess(venue.id) ? ' · 출입구 확인' : ' · 시설 정보')}
                saved={saved.savedIds.has(venue.id)} trip={saved.tripId === venue.id} canSetTrip={!!getCircuitAccess(venue.id)}
                disabled={!saved.canEdit} onSave={saved.save} onTrip={saved.chooseTrip} />)}
              {circuits.length > 5 && <CatalogOption label={showAllCircuits ? '서킷 접기' : '서킷 결과 모두 보기'} expanded={showAllCircuits}
                onPress={() => setShowAllCircuits(!showAllCircuits)} />}
            </>}
            {!waitingForSaved && result.status === 'results' && (
              <Text accessibilityLiveRegion="polite" style={styles.caption}>{`와인딩 · ${result.courses.length}곳`}</Text>
            )}
          </View>
        </>}
        ListEmptyComponent={waitingForSaved || circuits.length > 0 || (!filtered && archiveMatch) ? undefined : (
          <Text accessibilityLiveRegion="polite" style={[styles.caption, styles.row]}>
            {result.status === 'no-filter-matches' ? '선택한 조건에 맞는 코스가 없어요.' : '검색 결과가 없어요.'}
          </Text>
        )}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <CatalogCourseRow id={item.id} name={item.name} detail={item.region}
              badges={[
                ...item.sourceTags.map((tag) => sourceLabels[tag] ?? tag),
                ...(item.eligibility === 'browse_only' ? ['자료만 보기'] : []),
              ]}
              saved={saved.savedIds.has(item.id)} trip={saved.tripId === item.id} canSetTrip={!!item.entry}
              disabled={!saved.canEdit} onSave={saved.save} onTrip={saved.chooseTrip} />
          </View>
        )}
      />
      <View style={[styles.footer, { paddingBottom: insets.bottom + space.sm }]}>
        <SavedFeedback error={saved.error} writeError={saved.writeError} onRetry={saved.retry} />
        <View style={styles.actions}>
          <ActionButton label="지도에서 보기" onPress={() => router.navigate('/explore')} />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: space.md },
  header: { margin: space.lg, gap: space.sm },
  input: { minHeight: minTarget, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line,
    paddingHorizontal: space.md, paddingVertical: space.sm, color: color.paper, fontSize: font.body },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  category: { backgroundColor: color.shared, color: color.ink, fontSize: font.secondary, fontWeight: '700',
    paddingHorizontal: space.sm, paddingVertical: space.sm, textAlignVertical: 'center', minHeight: minTarget },
  filters: { gap: space.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line, paddingBottom: space.sm },
  groupLabel: { color: color.mutedText, fontSize: font.secondary, marginTop: space.xs },
  caption: { color: color.mutedText, fontSize: font.secondary },
  row: { marginHorizontal: space.lg, marginBottom: space.xs },
  footer: { gap: space.sm, backgroundColor: color.topRail, paddingHorizontal: space.lg,
    paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  actions: { flexDirection: 'row' },
});
