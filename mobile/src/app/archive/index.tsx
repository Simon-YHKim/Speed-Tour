import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { categories, description, filterCatalog, trackFor, type Category } from '@/archive/catalog';
import { art } from '@/kit';
import { findCourse, isBrowseOnly } from '@/winding/catalog';
import { color, font, minTarget, mosaic, space } from '@/theme';
import { CatalogOption } from '@/ui/CatalogOption';
import { Screen, SectionTitle } from '@/ui/Screen';
import { s } from '@/winding/WindingPage';

function support(item: ReturnType<typeof filterCatalog>[number]) {
  const road = findCourse(item.id);
  if (road && !isBrowseOnly(road)) return '공도 일지';
  const count = item.views.filter(view => trackFor(item.id, view.key)).length;
  return count ? `현장 HUD · ${count}개 레이아웃` : '자료만 보기';
}

export default function Archive() {
  const { filter, query: initialQuery } = useLocalSearchParams<{ filter?: string; query?: string }>();
  const [category, setCategory] = useState<Category>(
    filter && Object.hasOwn(categories, filter) ? filter as Category : 'all');
  const [query, setQuery] = useState(typeof initialQuery === 'string' ? initialQuery : '');
  const results = useMemo(() => filterCatalog(category, query), [category, query]);
  const { bottom } = useSafeAreaInsets();
  const circuit = category === 'circuit';

  return <Screen circuit={circuit} title={circuit ? '서킷' : '전체 자료'}
    onBack={() => router.canGoBack() ? router.back() : router.replace('/explore')}>
    <FlatList data={results} keyExtractor={v => v.id} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
      contentContainerStyle={{ paddingBottom: bottom + space.lg }}
      ListHeaderComponent={<>
        <SectionTitle circuit={circuit}>{circuit ? 'CIRCUIT SELECT' : 'ARCHIVE'}</SectionTitle>
        <View style={s.content}>
          <View style={styles.hero}>
            <Image source={circuit ? art.pitStraight : mosaic.road} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} />
            <Text style={[s.title, styles.title]}>{circuit ? '서킷 선택' : '코스 아카이브'}</Text>
          </View>
          <TextInput autoCapitalize="none" style={styles.input} placeholder="이름, 지역, 레이아웃"
            accessibilityLabel="카탈로그 검색" value={query} onChangeText={setQuery} placeholderTextColor={color.mutedText} />
          <View style={styles.filters}>
            {(Object.keys(categories) as Category[]).map(k => <CatalogOption key={k} label={categories[k]}
              selected={category === k} onPress={() => setCategory(k)} />)}
          </View>
          <Text accessibilityLiveRegion="polite" style={s.caption}>{categories[category]} · {results.length}{circuit || category === 'winding' ? '곳' : '개 항목'}</Text>
        </View>
      </>}
      ListEmptyComponent={<Text style={[s.body, styles.item]}>검색 결과가 없어요. 다른 이름이나 분류를 선택하세요.</Text>}
      renderItem={({ item }) => <Pressable accessibilityRole="link" style={({ pressed }) => [styles.item, pressed && styles.pressed]}
        onPress={() => router.push({ pathname: circuit ? '/circuit/[id]' : '/archive/[id]', params: { id: item.id } })}>
        <Text style={s.name}>{item.name}</Text>
        <Text style={s.accent}>{support(item)}</Text>
        <Text style={s.caption}>{item.country} · {description(item)}{item.views.length ? ` · 도형 ${item.views.length}개` : ''}</Text>
      </Pressable>} />
  </Screen>;
}

const styles = StyleSheet.create({
  hero: { height: 132, justifyContent: 'flex-end', backgroundColor: color.panel },
  title: { backgroundColor: 'rgba(12,17,26,0.75)', padding: space.sm },
  input: { backgroundColor: color.panel, borderWidth: 1, borderColor: color.line, padding: space.md,
    color: color.paper, fontSize: font.body, minHeight: minTarget },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  item: { marginHorizontal: space.md, marginBottom: space.sm, padding: space.md, gap: space.xs,
    backgroundColor: color.panel, borderWidth: 1, borderColor: color.line },
  pressed: { borderColor: color.shared },
});
