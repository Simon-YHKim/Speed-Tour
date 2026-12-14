import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { color, space } from '@/theme';
import { CatalogOption } from '@/ui/CatalogOption';
import { s } from '@/winding/WindingPage';
import type { Drawing, Venue } from './catalog';

export function LayoutPicker({ venue, selected, onChange }: {
  venue: Venue; selected?: Drawing; onChange: (drawing: Drawing) => void;
}) {
  const ink = venue.category === 'circuit' ? color.circuit : venue.category === 'winding' ? color.winding : color.shared;
  if (!selected) return <Text style={s.caption}>이 항목은 프리뷰 도형이 없어요.</Text>;
  return <>
    {venue.views.length > 1 && <ScrollView horizontal contentContainerStyle={styles.picker}>
      {venue.views.map(v => <CatalogOption key={v.key} label={venue.id === 'KR-INJE' ? v.label.split(' · ').slice(0, -1).join(' · ') : v.label}
        accessibilityLabel={v.label} selected={v.key === selected.key}
        onPress={() => onChange(v)} />)}
    </ScrollView>}
    <View style={[styles.plot, { borderLeftColor: ink }]}>
      <Svg viewBox={selected.frame} width="100%" height={170} accessibilityRole="image"
        accessibilityLabel={`${venue.name}, ${selected.label} 프리뷰`}>
        <Path d={selected.path} stroke={color.topRail} strokeWidth={35} fill="none" strokeLinejoin="round" />
        <Path d={selected.path} stroke={ink} strokeWidth={19} fill="none" strokeLinejoin="round" />
      </Svg>
      <Text style={s.name}>{selected.label}</Text>
      <Text style={s.caption}>{selected.type} · 참고용 도면</Text>
    </View>
  </>;
}

const styles = StyleSheet.create({
  picker: { flexDirection: 'row', gap: space.sm, paddingBottom: space.sm },
  plot: { backgroundColor: color.panel, padding: space.md, gap: space.xs, borderLeftWidth: 3 },
});
