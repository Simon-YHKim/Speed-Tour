import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { color, font, mosaic, space } from '@/theme';
import { primaryVehicle, vehicleSpec, type Profile } from './store';

/** The garage photo is decorative. Only the saved profile determines the vehicle label. */
export function GarageBanner({ profile, link = false }: { profile: Profile; link?: boolean }) {
  const vehicle = primaryVehicle(profile);
  return <View style={styles.banner}>
    <Image source={mosaic.garage} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} />
    <View style={styles.shade} />
    <Text style={styles.label}>{link ? '나의 차량' : profile.nickname || '이름 없는 드라이버'}</Text>
    <View style={styles.item}>
      <Text style={styles.name}>{vehicle?.name ?? (link ? '내 차량 등록' : '등록한 차량 없음')}</Text>
      {link && <Text style={styles.arrow} accessible={false}>›</Text>}
    </View>
    {!link && vehicle && <Text style={styles.spec}>{vehicleSpec(vehicle)}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  banner: { backgroundColor: color.panel, borderColor: color.line, borderWidth: 1, minHeight: 132, padding: space.md },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0, 0, 0, 0.4)' },
  label: { color: color.paper, fontWeight: '700', fontSize: font.secondary, flexGrow: 1, marginBottom: space.sm },
  item: { flexDirection: 'row', gap: space.md, alignItems: 'center', justifyContent: 'space-between' },
  name: { color: color.paper, fontWeight: '800', fontSize: 24, flexShrink: 1 },
  arrow: { color: color.paper, fontSize: 28 },
  spec: { color: color.paper, fontSize: font.secondary, marginTop: space.xs },
});
