import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  BoardError, boardErrorMessage, boardPost, deletePost, reportPost, type BoardPost, type ReportReason,
} from '@/adapters/board';
import { boardSpans, CourseCanvas, fitView, pointSpan } from '@/board/CourseCanvas';
import { postDate } from '@/board/course';
import { hideAuthor } from '@/board/local';
import { ConfirmDeletion } from '@/features/journal/ConfirmDeletion';
import { useJournalQuery } from '@/features/journal/useJournalQuery';
import type { Coordinate } from '@/geo/nearby';
import { space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Screen } from '@/ui/Screen';
import { useStillFocused } from '@/ui/useStillFocused';
import { formatDistance } from '@/winding/catalog';
import { Choice, s } from '@/winding/WindingPage';

const reasons: { value: ReportReason; label: string }[] = [
  { value: 'danger', label: '위험한 코스' }, { value: 'privacy', label: '개인정보·사유지' },
  { value: 'spam', label: '광고·도배' }, { value: 'other', label: '기타' },
];

export default function BoardPostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(async () => {
    try {
      return { post: await boardPost(id), error: null };
    } catch (error) {
      return { post: null, error: error instanceof BoardError ? error.kind : 'offline' as const };
    }
  }, [id]);
  const { snapshot, reload } = useJournalQuery(load);
  const result = snapshot.status === 'ready' ? snapshot.data : null;
  const insets = useSafeAreaInsets();

  return <Screen title="코스" onBack={() => router.canGoBack() ? router.back() : router.navigate('/board')}>
    <ScrollView contentContainerStyle={{ paddingBottom: Math.max(space.lg, insets.bottom) }}>
      <View style={s.content}>
        {snapshot.status === 'loading' && <Text style={s.caption}>불러오는 중…</Text>}
        {result?.error && <View style={s.panel}>
          <Text accessibilityRole="alert" style={s.body}>{boardErrorMessage[result.error]}</Text>
          <ActionButton label="다시 불러오기" variant="secondary" forward={false} onPress={reload} />
        </View>}
        {result?.post && <PostBody post={result.post} />}
      </View>
    </ScrollView>
  </Screen>;
}

function PostBody({ post }: { post: BoardPost }) {
  const fit = fitView(post.points);
  const [view, setView] = useState<{ center: Coordinate; span: number }>(fit ?? { center: post.points[0], span: pointSpan });
  const [reporting, setReporting] = useState(false);
  const [notice, setNotice] = useState('');
  const focused = useStillFocused();
  const leave = () => { if (focused.current) router.back(); };
  const zoom = (delta: 1 | -1) => setView(current => {
    const index = boardSpans.findIndex(span => span <= current.span);
    const next = boardSpans[Math.max(0, Math.min(boardSpans.length - 1, (index < 0 ? boardSpans.length - 1 : index) + delta))];
    return { ...current, span: next };
  });
  const meta = [post.city, post.nickname || '이름 없는 드라이버', formatDistance(post.distanceM / 1000),
    `점 ${post.points.length}개`, postDate(post.createdAt)].join(' · ');

  async function act(work: () => Promise<void>, done: string) {
    try {
      await work();
      setNotice(done);
    } catch (error) {
      setNotice(boardErrorMessage[error instanceof BoardError ? error.kind : 'offline']);
    }
  }

  return <>
    <Text accessibilityRole="header" style={s.title}>{post.title}</Text>
    <Text style={s.caption}>{meta}</Text>
    <CourseCanvas points={post.points} center={view.center} spanKm={view.span}
      onMove={center => setView(current => ({ ...current, center }))} onZoom={zoom} />
    <View style={s.row}>
      <ActionButton label="축소" variant="secondary" forward={false} onPress={() => zoom(-1)} />
      <ActionButton label="확대" variant="secondary" forward={false} onPress={() => zoom(1)} />
      {fit && <ActionButton label="코스 전체" variant="secondary" forward={false} onPress={() => setView(fit)} />}
    </View>
    {!!post.note && <Text style={s.body}>{post.note}</Text>}
    <Text style={s.caption}>회원이 올린 코스예요. 길 안내가 아니고, 통제·공사·사유지 여부는 확인되지 않았어요.</Text>
    {!!notice && <Text accessibilityRole="alert" style={s.body}>{notice}</Text>}
    {post.mine
      ? <ConfirmDeletion target="코스" message="게시판에서 이 코스를 지웁니다. 되돌릴 수 없어요."
          remove={async () => { await deletePost(post.id); leave(); }} />
      : <>
        {reporting
          ? <View style={[s.panel, styles.gap]}>
            <Text style={s.name}>신고 사유</Text>
            <View style={styles.wrap} accessibilityRole="radiogroup">
              {reasons.map(reason => <Choice key={reason.value} label={reason.label} selected={false}
                onPress={() => { setReporting(false); void act(() => reportPost(post.id, reason.value), '신고했어요. 관리자가 확인해요.'); }} />)}
            </View>
            <ActionButton label="취소" variant="secondary" forward={false} onPress={() => setReporting(false)} />
          </View>
          : <ActionButton label="신고" variant="secondary" forward={false} onPress={() => setReporting(true)} />}
        <ActionButton label="이 작성자 글 숨기기" variant="secondary" forward={false}
          onPress={() => void act(async () => { await hideAuthor(post.authorKey); leave(); }, '이 작성자의 글을 숨겼어요.')} />
      </>}
  </>;
}

const styles = StyleSheet.create({
  gap: { gap: space.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
