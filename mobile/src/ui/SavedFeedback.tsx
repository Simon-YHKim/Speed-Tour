import { StyleSheet, Text, View } from 'react-native';

import { color, font, space } from '@/theme';
import { CatalogOption } from '@/ui/CatalogOption';

type Props = { error?: string; writeError: string; onRetry: () => void };

export function SavedFeedback({ error, writeError, onRetry }: Props) {
  if (!error && !writeError) return null;
  return (
    <View style={styles.feedback}>
      {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.message}>{error}</Text>}
      {!!writeError && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.message}>{writeError}</Text>}
      {!!error && <CatalogOption label="다시 불러오기" onPress={onRetry} />}
    </View>
  );
}

const styles = StyleSheet.create({
  feedback: { alignItems: 'flex-start', gap: space.sm },
  message: { color: color.shared, fontSize: font.body },
});
