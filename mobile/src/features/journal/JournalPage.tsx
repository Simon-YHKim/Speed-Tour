import type { ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Screen, SectionTitle } from '@/ui/Screen';
import { s } from '@/winding/WindingPage';

export function JournalPage({ section, title, onBack, children, footer, circuit = false }: {
  circuit?: boolean;
  section?: string; title?: string; onBack?: () => void; children: ReactNode; footer: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return <Screen winding={!circuit} circuit={circuit} title={title} onBack={onBack}>
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={s.scroll}>
      {section && <SectionTitle winding={!circuit} circuit={circuit}>{section}</SectionTitle>}
      <View style={s.content}>{children}</View>
    </ScrollView>
    <View style={[s.footer, { paddingBottom: Math.max(space.sm, insets.bottom) }]}>{footer}</View>
  </Screen>;
}

export function JournalLoadError({ reload }: { reload: () => void }) {
  return <>
    <Text accessibilityRole="alert" style={s.body}>저장된 일지를 불러오지 못했어요.</Text>
    <ActionButton label="다시 열기" onPress={reload} variant="secondary" />
  </>;
}
