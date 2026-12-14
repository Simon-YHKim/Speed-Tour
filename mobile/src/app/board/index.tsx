import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BoardError, boardErrorMessage, boardCities, boardPosts, type BoardPost } from '@/adapters/board';
import { CityPicker } from '@/board/CityPicker';
import { cityByKey, nearestCity, postDate } from '@/board/course';
import { readHiddenAuthors, readLastCity, saveLastCity } from '@/board/local';
import { useLastKnownPosition } from '@/geo/useLastKnownPosition';
import { color, minTarget, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Screen } from '@/ui/Screen';
import { formatDistance } from '@/winding/catalog';
import { s } from '@/winding/WindingPage';

type Page = { city: string; posts: BoardPost[]; next: string | null };

/** The course suggestion board: one list per city or county, members only (DECISIONS 26.12.15 04:12). */
export default function BoardScreen() {
  const insets = useSafeAreaInsets();
  const here = useLastKnownPosition();
  const [chosen, setChosen] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [page, setPage] = useState<Page | null>(null);
  const [counts, setCounts] = useState<Map<string, number>>(new Map());
  const [hidden, setHidden] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<BoardError['kind'] | null>(null);
  // The nearest city is only a suggestion in the picker: the board asks the server for a city the driver chose.
  const suggested = here ? nearestCity(here)?.key ?? null : null;
  const city = chosen;
  // Only the latest request may change the screen: a slow reply for the previous city, or one that lands after
  // the screen lost focus, is dropped.
  const request = useRef(0);

  const load = useCallback(async (key: string, before?: string) => {
    const id = ++request.current;
    setBusy(true);
    setError(null);
    try {
      const [result, list, hide] = await Promise.all([boardPosts(key, before),
        before ? null : boardCities(), before ? null : readHiddenAuthors()]);
      if (id !== request.current) return;
      setPage(previous => before && previous?.city === key
        ? { city: key, posts: [...previous.posts, ...result.posts], next: result.next }
        : { city: key, ...result });
      if (list) setCounts(new Map(list.map(item => [item.city, item.count])));
      if (hide) setHidden(hide);
    } catch (failure) {
      if (id !== request.current) return;
      const kind = failure instanceof BoardError ? failure.kind : 'offline';
      setError(kind);
      // Without membership the board is closed: what was read before goes too.
      if (kind === 'not_member' || kind === 'suspended') {
        setPage(null);
        setCounts(new Map());
      }
    } finally {
      if (id === request.current) setBusy(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    let live = true;
    void (async () => {
      const key = chosen ?? await readLastCity().catch(() => null);
      if (!live) return;
      if (!key) setPicking(true);
      else if (!chosen) setChosen(key);
      else await load(key);
    })();
    return () => {
      live = false;
      request.current += 1;
      setBusy(false);
    };
  }, [chosen, load]));

  function choose(key: string) {
    setPicking(false);
    if (key === chosen) return;
    setPage(null);
    setChosen(key);
    void saveLastCity(key);
  }

  const posts = page?.city === city ? page.posts.filter(post => post.mine || !hidden.includes(post.authorKey)) : [];
  const hiddenCount = page?.city === city ? page.posts.length - posts.length : 0;

  return <Screen title="코스 게시판" onBack={() => router.canGoBack() ? router.back() : router.navigate('/explore')}>
    <ScrollView contentContainerStyle={{ paddingBottom: Math.max(space.lg, insets.bottom) }}>
      <View style={s.content}>
        <Text style={s.body}>회원이 직접 찍어 올린 코스예요. 시·군마다 따로 모아요.</Text>
        <View style={s.panel}>
          <Text style={s.caption}>지금 보는 곳</Text>
          <Text accessibilityRole="header" style={s.title}>{city ?? '지역을 골라 주세요'}</Text>
          <ActionButton label={picking ? '지역 고르기 닫기' : '지역 바꾸기'} variant="secondary" forward={false}
            onPress={() => setPicking(!picking)} />
          {picking && <CityPicker selected={city} suggested={suggested} counts={counts} onSelect={choose} />}
        </View>
        {!picking && counts.size > 0 && <View style={styles.wrap}>
          <Text style={s.caption}>글이 있는 곳</Text>
          <View style={styles.chips}>
            {[...counts].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([key, count]) =>
              <Pressable key={key} accessibilityRole="button" accessibilityLabel={`${key}, 글 ${count}개`}
                accessibilityState={{ selected: key === city }} onPress={() => choose(key)}
                style={[styles.chip, key === city && styles.chipOn]}>
                <Text style={[s.name, key === city && { color: color.ink }]}>{cityByKey.get(key)?.name ?? key} {count}</Text>
              </Pressable>)}
          </View>
        </View>}
        <ActionButton label="코스 올리기" onPress={() => router.push(city ? { pathname: '/board/new', params: { city } } : '/board/new')} />
        {error && <View style={s.panel}>
          <Text accessibilityRole="alert" style={s.body}>{boardErrorMessage[error]}</Text>
          {error === 'not_member'
            ? <ActionButton label="설정 열기" variant="secondary" onPress={() => router.push('/settings')} />
            : city && <ActionButton label="다시 불러오기" variant="secondary" forward={false} disabled={busy}
              onPress={() => void load(city)} />}
        </View>}
        {busy && !page && <Text style={s.caption}>불러오는 중…</Text>}
        {page?.city === city && !error && posts.length === 0 &&
          <Text style={s.body}>{city}에 올라온 코스가 아직 없어요. 첫 코스를 올려 보세요.</Text>}
        {posts.map(post => <PostRow key={post.id} post={post} />)}
        {hiddenCount > 0 && <Text style={s.caption}>숨긴 작성자의 글 {hiddenCount}개는 보이지 않아요.</Text>}
        {page?.city === city && page.next && <ActionButton label={busy ? '불러오는 중…' : '더 보기'} variant="secondary"
          forward={false} disabled={busy} onPress={() => void load(page.city, page.next ?? undefined)} />}
        <Text style={s.caption}>회원만 볼 수 있어요. 올라온 코스는 길 안내가 아니에요. 통제 구간과 도로 상황은 직접 확인하고 법규를 지켜 주세요.</Text>
      </View>
    </ScrollView>
  </Screen>;
}

function PostRow({ post }: { post: BoardPost }) {
  const meta = [post.nickname || '이름 없는 드라이버', formatDistance(post.distanceM / 1000), `점 ${post.points.length}개`,
    postDate(post.createdAt)].join(' · ');
  return <Pressable accessibilityRole="button" accessibilityLabel={`${post.title}, ${meta}${post.mine ? ', 내 글' : ''}`}
    onPress={() => router.push({ pathname: '/board/[id]', params: { id: post.id } })}
    style={({ pressed }) => [s.panel, styles.row, pressed && { opacity: 0.8 }]}>
    <Text style={s.name}>{post.title}</Text>
    <Text style={s.caption}>{meta}</Text>
    {!!post.note && <Text style={s.caption} numberOfLines={2}>{post.note}</Text>}
    {post.mine && <Text style={s.accent}>내 글</Text>}
  </Pressable>;
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { minHeight: minTarget, justifyContent: 'center', paddingHorizontal: space.md, borderWidth: 1,
    borderColor: color.line, backgroundColor: color.panel },
  chipOn: { backgroundColor: color.shared, borderColor: color.shared },
  row: { minHeight: minTarget },
});
