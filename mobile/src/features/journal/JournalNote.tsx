import { useState } from 'react';
import { Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';

import { useDriveAction } from '@/features/drive/useDrive';
import { writeSessionNote } from '@/storage/journal';
import { color, font, minTarget, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { s } from '@/winding/WindingPage';

export function JournalNote({ id, note }: { id: string; note: string | null }) {
  const [saved, setSaved] = useState(note ?? '');
  const [draft, setDraft] = useState(saved);
  const [feedback, setFeedback] = useState('');
  const action = useDriveAction();
  const body = draft.trim() ? draft : '';

  return <View style={styles.editor}>
    <Text style={s.name} accessibilityRole="header">메모</Text>
    <TextInput accessibilityLabel="주행 메모, 선택 입력" multiline editable={!action.busy} value={draft}
      placeholder="주행 소감을 남겨 보세요" placeholderTextColor={color.mutedText} style={styles.input}
      onChangeText={value => { setDraft(value); setFeedback(''); }} />
    <ActionButton label="메모 저장" variant="secondary" forward={false} disabled={action.busy || body === saved}
      onPress={() => void action.run(async () => {
        await writeSessionNote(id, body);
        setDraft(body);
        setSaved(body);
        setFeedback(body ? '메모를 저장했어요.' : '메모를 지웠어요.');
        Keyboard.dismiss();
      }, '메모를 저장하지 못했어요. 다시 시도해 주세요.')} />
    {!!action.error && !feedback && <Text style={s.caption} accessibilityRole="alert">{action.error}</Text>}
    {!!feedback && <Text style={s.caption} accessibilityLiveRegion="polite">{feedback}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  editor: { gap: space.sm },
  input: {
    minHeight: minTarget, minWidth: minTarget, padding: space.sm, borderWidth: 1, borderColor: color.line,
    backgroundColor: color.panel, color: color.paper, fontSize: font.body, textAlignVertical: 'top',
  },
});
