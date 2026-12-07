import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { color, font, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Eyebrow, Screen, SectionTitle, Title } from '@/ui/Screen';

type Props = { section: string; screenId: string; title: string; note: string; back?: boolean };

/** Stand-in for a phase-1 screen that a later slice builds. Says so instead of faking content. */
export function Placeholder({ section, screenId, title, note, back = false }: Props) {
  return (
    <Screen>
      <SectionTitle>{section}</SectionTitle>
      <Eyebrow>{screenId}</Eyebrow>
      <Title>{title}</Title>
      <Text style={styles.note}>{note}</Text>
      {back && (
        <View style={styles.actions}>
          <ActionButton label="돌아가기" variant="secondary" forward={false} onPress={() => router.back()} />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  note: {
    marginTop: space.md,
    marginHorizontal: space.lg,
    fontSize: font.body,
    lineHeight: 24,
    color: color.mutedText,
  },
  actions: { flexDirection: 'row', margin: space.lg, marginTop: space.xl },
});
