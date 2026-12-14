import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { color, font, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { findCourse } from '@/winding/catalog';
import { CourseMap } from '@/winding/CourseMap';
import { type Mission, missionVenues } from './missions';

const suggestions = ['SS1', 'SS2', 'SS11'].flatMap(id => {
  const course = findCourse(id);
  const venue = missionVenues.find(place => place.id === id);
  return course && venue ? [{ venue, course }] : [];
});

export function AreaChooser({ message, choose, find, search }: {
  message?: string;
  choose: (venue: Mission) => void;
  find: () => void;
  search: () => void;
}) {
  const [selected, setSelected] = useState(suggestions[0]?.venue);
  return <View style={s.page}>
    <Text style={s.kicker}>CHOOSE YOUR AREA</Text>
    <Text accessibilityRole="header" style={s.title}>어디를 둘러볼까요</Text>
    <Text style={s.note}>위치 없이도 지역을 골라 볼 수 있어요.</Text>
    {!!message && <Text accessibilityLiveRegion="polite" style={s.notice}>{message}</Text>}
    {suggestions.map(({ venue, course }) => {
      const checked = venue === selected;
      return <Pressable key={venue.id} accessibilityRole="radio" accessibilityState={{ checked }}
        accessibilityLabel={venue.name + ' 기준으로 보기'} onPress={() => setSelected(venue)}
        style={[s.option, checked && { borderColor: color.shared }]}>
        <CourseMap small course={course} />
        <View style={s.name}>
          <Text style={s.heading}>{venue.name}</Text>
          <Text style={s.note}>{venue.region}</Text>
        </View>
        {checked && <Text style={s.check}>✓</Text>}
      </Pressable>;
    })}
    {selected && <ActionButton label="선택한 지역 둘러보기" forward={false} onPress={() => choose(selected)} />}
    <ActionButton label="현재 위치 사용" forward={false} variant="secondary" onPress={find} />
    <ActionButton label="다른 지역 찾기" variant="secondary" onPress={search} />
  </View>;
}

const s = StyleSheet.create({
  page: { padding: space.md, gap: space.sm },
  kicker: { fontFamily: font.display, fontSize: 21, color: color.paper },
  title: { color: color.paper, fontSize: font.title, letterSpacing: -1, fontWeight: '800' },
  note: { color: color.mutedText, fontSize: font.secondary, marginBottom: space.xs },
  notice: { color: color.paper, fontSize: font.secondary, backgroundColor: color.panel,
    padding: space.md, borderLeftWidth: 3, borderColor: color.shared },
  option: { flexDirection: 'row', alignItems: 'center', minHeight: 104, padding: space.md,
    gap: space.md, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line },
  heading: { fontSize: 20, fontWeight: '700', color: color.paper },
  name: { flex: 1, gap: space.xs },
  check: { fontSize: 20, color: color.shared, fontWeight: '800' },
});
