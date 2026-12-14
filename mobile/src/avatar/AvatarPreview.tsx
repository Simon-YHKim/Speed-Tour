import { memo, useMemo } from 'react';
import { SvgXml } from 'react-native-svg';

import { renderAvatarSvg, type AvatarSpec } from './index';

type Props = {
  spec: AvatarSpec;
  /** dp. Multiples of 64 keep full portraits crisp (one cell per whole dp). */
  size: number;
  /** Head region only, for small option chips. */
  crop?: boolean;
};

function AvatarSvg({ spec, size, crop = false }: Props) {
  const xml = useMemo(() => renderAvatarSvg(spec, size, crop), [spec, size, crop]);
  return <SvgXml xml={xml} width={size} height={size} accessible={false} />;
}

// A portrait is a few hundred SVG nodes. Option chips get a new spec object on every tap even when
// their avatar is unchanged, so compare the contents and skip those redraws.
const same = (a: Props, b: Props) => a.size === b.size && a.crop === b.crop &&
  (Object.keys(a.spec) as (keyof AvatarSpec)[]).every(key => a.spec[key] === b.spec[key]);

/** Decorative: the parent gives the portrait its accessibility label (see describeAvatar). */
export const AvatarPreview = memo(AvatarSvg, same);
