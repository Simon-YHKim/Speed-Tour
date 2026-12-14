import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { parseAvatarSpec } from '@/avatar';
import { AvatarStudio } from '@/avatar/AvatarStudio';
import { useDriveAction } from '@/features/drive/useDrive';
import { DriverPortrait, portraitLabel, usePortrait } from '@/profile/DriverPortrait';
import { pickPortraitPhoto, savePortrait } from '@/profile/portrait';
import { space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { useHideBottomBar } from '@/ui/barRoutes';
import { Screen } from '@/ui/Screen';
import { s } from '@/winding/WindingPage';

const back = () => router.canGoBack() ? router.back() : router.navigate('/profile');

/** The driver card portrait: a photo from the library or a pixel avatar, kept on this device only. */
export default function PortraitScreen() {
  const portrait = usePortrait();
  const [studio, setStudio] = useState(false);
  const action = useDriveAction();
  const insets = useSafeAreaInsets();
  const avatar = portrait?.kind === 'avatar' ? parseAvatarSpec(portrait.spec) : null;
  // The studio has its own action row at the bottom; the app bar would stack a second row under it.
  useHideBottomBar(studio);

  if (studio) {
    return <Screen title="아바타 만들기" onBack={() => setStudio(false)}>
      {!!action.error && <Text accessibilityRole="alert" style={[s.body, styles.error]}>{action.error}</Text>}
      <AvatarStudio initial={avatar} onCancel={() => setStudio(false)}
        onSave={spec => void action.run(async () => {
          await savePortrait({ kind: 'avatar', spec });
          setStudio(false);
        }, '아바타를 저장하지 못했어요. 다시 시도해 주세요.')} />
    </Screen>;
  }

  return <Screen title="초상화" onBack={back}>
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(space.lg, insets.bottom) }]}>
      <View style={styles.stage} accessible accessibilityRole="image" accessibilityLabel={`지금 초상화, ${portraitLabel(portrait)}`}>
        <DriverPortrait portrait={portrait} size={192} />
      </View>
      <ActionButton label="사진 고르기" disabled={action.busy} onPress={() => void action.run(async () => {
        const photo = await pickPortraitPhoto();
        if (photo) await savePortrait(photo);
      }, '사진을 불러오지 못했어요. 다른 사진으로 해 보세요.')} />
      <ActionButton label={avatar ? '아바타 고치기' : '아바타 만들기'} variant="secondary" disabled={action.busy}
        onPress={() => setStudio(true)} />
      {portrait && <ActionButton label="초상화 지우기" variant="secondary" forward={false} disabled={action.busy}
        onPress={() => void action.run(async () => { await savePortrait(null); }, '지우지 못했어요. 다시 시도해 주세요.')} />}
      {!!action.error && <Text accessibilityRole="alert" style={s.body}>{action.error}</Text>}
      <Text style={s.caption}>초상화는 이 기기와 기기 백업에만 저장돼요. 게시판이나 스피드 투어 서버로 보내지 않아요. 사진은 가운데를 정사각형으로 잘라 512px로 줄여 둬요.</Text>
    </ScrollView>
  </Screen>;
}

const styles = StyleSheet.create({
  content: { marginHorizontal: space.md, marginTop: space.lg, gap: space.md },
  stage: { alignItems: 'center', paddingVertical: space.md },
  error: { paddingHorizontal: space.md, paddingVertical: space.sm },
});
