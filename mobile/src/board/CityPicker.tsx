import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { space } from '@/theme';
import { Choice, s } from '@/winding/WindingPage';

import { cities, cityByKey } from './course';

const provinces = [...new Set(cities.map(city => city.sido))];

/** Province first, then its city or county: 167 boards fit on one screen this way. */
export function CityPicker({ selected, suggested, counts, onSelect }: {
  selected: string | null;
  suggested?: string | null;
  counts?: ReadonlyMap<string, number>;
  onSelect: (key: string) => void;
}) {
  const [province, setProvince] = useState(cityByKey.get(selected ?? suggested ?? '')?.sido ?? null);
  const label = (key: string) => {
    const count = counts?.get(key);
    return count ? `${cityByKey.get(key)?.name ?? key} ${count}` : cityByKey.get(key)?.name ?? key;
  };
  return <View style={styles.picker}>
    {suggested && suggested !== selected && <View style={styles.row}>
      <Text style={s.caption}>가까운 곳</Text>
      <Choice label={suggested} selected={false} onPress={() => onSelect(suggested)} />
    </View>}
    <Text style={s.caption}>시·도</Text>
    <View style={styles.wrap} accessibilityRole="radiogroup">
      {provinces.map(name => <Choice key={name} label={name} selected={province === name} onPress={() => setProvince(name)} />)}
    </View>
    {province && <>
      <Text style={s.caption}>{province}의 시·군</Text>
      <View style={styles.wrap} accessibilityRole="radiogroup">
        {cities.filter(city => city.sido === province).map(city => <Choice key={city.key} label={label(city.key)}
          accessibilityLabel={counts?.get(city.key) ? `${city.key}, 글 ${counts.get(city.key)}개` : city.key}
          selected={selected === city.key} onPress={() => onSelect(city.key)} />)}
      </View>
    </>}
  </View>;
}

const styles = StyleSheet.create({
  picker: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
