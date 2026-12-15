import { useState } from 'react';
import { Text, View } from 'react-native';

import { useDriveAction } from '@/features/drive/useDrive';
import { withObject } from '@/format/particle';
import { ActionButton } from '@/ui/ActionButton';
import { s } from '@/winding/WindingPage';

export function ConfirmDeletion({ target, message, remove }: {
  target: string; message: string; remove: () => Promise<void>;
}) {
  const [confirm, setConfirm] = useState(false);
  const action = useDriveAction();
  if (!confirm) return <ActionButton label={`${target} 삭제`} variant="secondary" forward={false}
    onPress={() => setConfirm(true)} />;
  return <View style={s.panel}>
    <Text accessibilityRole="alert" style={s.name}>{withObject(target)} 삭제할까요?</Text>
    <Text style={s.caption}>{message}</Text>
    <View style={s.row}>
      <ActionButton label="취소" disabled={action.busy} variant="secondary" forward={false} onPress={() => setConfirm(false)} />
      <ActionButton label={`${target} 삭제 확인`} disabled={action.busy} variant="winding" forward={false}
        onPress={() => void action.run(async () => {
          await remove();
          setConfirm(false);
        }, '삭제하지 못했어요. 다시 시도해 주세요.')} />
    </View>
    {!!action.error && <Text accessibilityRole="alert" style={s.caption}>{action.error}</Text>}
  </View>;
}
