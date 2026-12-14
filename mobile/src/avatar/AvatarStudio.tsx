import { memo, useCallback, useDeferredValue, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, font, minTarget, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { CatalogOption } from '@/ui/CatalogOption';

import { AvatarPreview } from './AvatarPreview';
import {
  applyAvatarOption, avatarCategories, defaultAvatarSpec, describeAvatar, isAvatarOptionSelected, parseAvatarSpec,
  randomAvatarSpec, type AvatarCategory, type AvatarCategoryId, type AvatarOption, type AvatarSpec,
} from './index';

const PORTRAIT = 192;
/** A short window (a phone held sideways) keeps room for the option grid with a smaller preview. */
const SHORT_PORTRAIT = 96;
const CHIP = 64;
const COLUMNS = 4;

type Props = {
  initial?: AvatarSpec | null;
  onSave: (spec: AvatarSpec) => void;
  onCancel: () => void;
};

/** Avatar maker for the driver card portrait. Fills its parent; the route supplies the page frame. */
export function AvatarStudio({ initial, onSave, onCancel }: Props) {
  const insets = useSafeAreaInsets();
  const short = useWindowDimensions().height < 560;
  const [spec, setSpec] = useState(() => parseAvatarSpec(initial) ?? defaultAvatarSpec());
  const [categoryId, setCategoryId] = useState<AvatarCategoryId>(spec.type === 'animal' ? 'animal' : 'hair');
  const categories = useMemo(() => avatarCategories(spec), [spec]);
  // A random avatar of the other type can hide the open category.
  const category = categories.find(entry => entry.id === categoryId) ?? categories[0];
  // Each chip shows the avatar with its option applied. After a random roll every chip redraws;
  // deferring them keeps the tap and the big preview immediate.
  const chipSpec = useDeferredValue(spec);
  const select = useCallback((id: AvatarCategoryId, option: string | null) => {
    setSpec(current => applyAvatarOption(current, id, option));
  }, []);

  return (
    <View style={styles.root}>
      <View style={styles.stage} accessible accessibilityRole="image"
        accessibilityLabel={`아바타 미리보기, ${describeAvatar(spec)}`}>
        <AvatarPreview spec={spec} size={short ? SHORT_PORTRAIT : PORTRAIT} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs}
        contentContainerStyle={styles.tabRow}>
        {categories.map(entry => (
          <CatalogOption key={entry.id} label={entry.label} selected={entry.id === category.id}
            onPress={() => setCategoryId(entry.id)} />
        ))}
      </ScrollView>
      <FlatList
        key={category.id}
        data={category.options}
        keyExtractor={option => option.id ?? 'none'}
        numColumns={COLUMNS}
        // Rows of 4 chips, a few hundred SVG nodes each: keep only about two screens of rows mounted.
        initialNumToRender={3}
        maxToRenderPerBatch={2}
        windowSize={2}
        contentContainerStyle={styles.grid}
        renderItem={({ item }) => (
          <OptionCell option={item} category={category.id} view={category.view} spec={chipSpec}
            selected={isAvatarOptionSelected(spec, category.id, item.id)} onSelect={select} />
        )}
      />
      <View style={[styles.actions, { paddingBottom: Math.max(space.lg, insets.bottom) }]}>
        <ActionButton label="무작위" variant="secondary" forward={false} onPress={() => setSpec(randomAvatarSpec())} />
        <ActionButton label="취소" variant="secondary" forward={false} onPress={onCancel} />
        <ActionButton label="저장" forward={false} onPress={() => onSave(spec)} />
      </View>
    </View>
  );
}

type CellProps = {
  option: AvatarOption;
  category: AvatarCategoryId;
  view: AvatarCategory['view'];
  /** The avatar the option is tried on; the chip shows the result of choosing it. */
  spec: AvatarSpec;
  selected: boolean;
  onSelect: (category: AvatarCategoryId, option: string | null) => void;
};

const OptionCell = memo(function OptionCell({ option, category, view, spec, selected, onSelect }: CellProps) {
  const tried = view === 'swatch' ? null : applyAvatarOption(spec, category, option.id);
  return (
    <View style={styles.slot}>
      <Pressable accessibilityRole="button" accessibilityLabel={option.label} accessibilityState={{ selected }}
        onPress={() => onSelect(category, option.id)}
        style={({ pressed }) => [styles.cell, selected && styles.cellSelected, pressed && styles.pressed]}>
        {tried
          ? <AvatarPreview spec={tried} size={CHIP} crop={view === 'head'} />
          : <View style={[styles.swatch, { backgroundColor: option.id ?? undefined }]} />}
        {view !== 'swatch' && (
          <Text style={[styles.cellLabel, selected && styles.cellLabelSelected]} numberOfLines={2}>
            {option.label}
          </Text>
        )}
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.base },
  stage: {
    alignItems: 'center',
    paddingVertical: space.md,
    backgroundColor: color.panel,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.line,
  },
  tabs: { flexGrow: 0 },
  tabRow: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
  grid: { paddingHorizontal: space.lg - space.xs / 2, paddingBottom: space.md },
  slot: { width: `${100 / COLUMNS}%`, padding: space.xs / 2 },
  cell: {
    flex: 1,
    minHeight: minTarget,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    padding: space.xs,
    backgroundColor: color.panel,
    borderWidth: 2,
    borderColor: color.line,
  },
  cellSelected: { borderColor: color.shared },
  pressed: { opacity: 0.8 },
  swatch: { width: minTarget, height: minTarget, borderWidth: 1, borderColor: color.line },
  cellLabel: { color: color.paper, fontSize: font.secondary, textAlign: 'center' },
  cellLabelSelected: { color: color.shared, fontWeight: '700' },
  actions: {
    flexDirection: 'row',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
});
