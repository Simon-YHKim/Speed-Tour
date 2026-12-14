import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, Path, Pattern, Rect } from 'react-native-svg';

import { color, font, minTarget, space } from '@/theme';
import { CatalogOption } from '@/ui/CatalogOption';
import { s } from '@/winding/WindingPage';
import type { Drawing, Venue } from './catalog';

export function drawingName(view: Drawing) {
  if (view.key === 'KR-INJE::north') return '북 코스';
  if (view.key === 'KR-INJE::south') return '남 코스';
  return view.label.replace(/\s*·\s*[\d.]+\s*km$/i, '');
}

export function LayoutPicker({ venue, selected, onChange, briefing = false }: {
  venue: Venue; selected?: Drawing; onChange: (drawing: Drawing) => void; briefing?: boolean;
}) {
  const ink = venue.category === 'circuit' ? color.circuit : venue.category === 'winding' ? color.winding : color.shared;
  if (!selected) return <Text style={s.caption}>이 항목은 프리뷰 도형이 없어요.</Text>;
  const inje = venue.id === 'KR-INJE';
  return <>
    {inje ? <View style={s.row} accessibilityRole="radiogroup">
      {venue.views.map(v => {
        const active = v.key === selected.key;
        return <Pressable key={v.key} accessibilityRole="radio" accessibilityLabel={v.label}
          accessibilityState={{ checked: active }} onPress={() => onChange(v)} style={[styles.tab, active && styles.active]}>
          <Text style={[styles.label, active && { color: color.ink }]}>{drawingName(v)}</Text>
        </Pressable>;
      })}
    </View> : venue.views.length > 1 && <ScrollView horizontal contentContainerStyle={styles.picker}>
      {venue.views.map(v => <CatalogOption key={v.key} label={v.label} selected={v.key === selected.key}
        onPress={() => onChange(v)} />)}
    </ScrollView>}
    <View style={styles.plot} accessible accessibilityRole="image" accessibilityLabel={venue.name + ', ' + selected.label + ' 도면'}>
      <Svg width="100%" height={briefing ? 178 : 240}>
        <Defs><Pattern id="layoutGrid" width={24} height={24} patternUnits="userSpaceOnUse">
          <Path d="M24 0H0V24" fill="none" stroke={color.line} opacity={0.5} />
        </Pattern></Defs>
        <Rect width="100%" height="100%" fill="url(#layoutGrid)" />
        <Svg viewBox={selected.frame} width="100%" height="100%">
          <Path d={selected.path} stroke={ink} strokeWidth={18} fill="none" strokeLinejoin="round" />
        </Svg>
      </Svg>
      {inje && <Text style={[s.caption, styles.north]}>↑ N</Text>}
    </View>
    {!briefing && <>
      <Text style={s.name}>{selected.label}</Text>
      <Text style={s.caption}>{selected.type} · 참고용 도면</Text>
    </>}
  </>;
}

const styles = StyleSheet.create({
  picker: { flexDirection: 'row', gap: space.sm },
  plot: { backgroundColor: color.panel, borderWidth: 1, borderColor: color.line },
  north: { position: 'absolute', top: space.sm, right: space.sm },
  tab: { flex: 1, minHeight: minTarget, borderWidth: 1, borderColor: color.line, justifyContent: 'center' },
  active: { backgroundColor: color.shared, borderColor: color.shared },
  label: { fontSize: font.secondary, fontWeight: '700', color: color.paper, textAlign: 'center' },
});
