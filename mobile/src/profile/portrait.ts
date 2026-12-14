// The driver card portrait: a photo from the library or a generated avatar. It stays in the same on-device
// key-value store as the card and is never sent to the relay or the course board (DECISIONS 26.12.15 04:12).

export type Portrait =
  | { kind: 'photo'; jpegBase64: string }
  | { kind: 'avatar'; spec: unknown };

const portraitKey = 'profile.portrait.v1';
/** 512 px is twice the largest place the card shows it, and keeps one photo under about 100 KB. */
export const photoSize = 512;
// A JPEG of 512 × 512 at 0.8 is far below this; anything bigger is not something this module wrote.
const maxBase64 = 400_000;

function getStore() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- Load inside the operation so a missing native module reaches the UI error path.
  return (require('expo-sqlite/kv-store') as typeof import('expo-sqlite/kv-store')).Storage;
}

export function parsePortrait(raw: string | null): Portrait | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (value.kind === 'photo' && typeof value.jpegBase64 === 'string' && value.jpegBase64.length > 0
      && value.jpegBase64.length <= maxBase64 && /^[A-Za-z0-9+/]+=*$/.test(value.jpegBase64)) {
      return { kind: 'photo', jpegBase64: value.jpegBase64 };
    }
    if (value.kind === 'avatar' && value.spec && typeof value.spec === 'object') return { kind: 'avatar', spec: value.spec };
  } catch {
    // A damaged value reads as no portrait.
  }
  return null;
}

export async function readPortrait() {
  return parsePortrait(await getStore().getItemAsync(portraitKey));
}

// The card, the portrait screen and the bottom bar show the same portrait; a save tells all of them.
let current: Portrait | null | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());

export async function savePortrait(portrait: Portrait | null) {
  const store = getStore();
  if (portrait) await store.setItemAsync(portraitKey, JSON.stringify(portrait));
  else await store.removeItemAsync(portraitKey);
  current = portrait;
  emit();
  return portrait;
}

/** Subscribe to the stored portrait; the first subscriber loads it. `undefined` means not read yet. */
export function subscribePortrait(listener: () => void) {
  listeners.add(listener);
  if (current === undefined) {
    readPortrait().catch(() => null).then(value => {
      if (current === undefined) {
        current = value;
        emit();
      }
    });
  }
  return () => { listeners.delete(listener); };
}
export const currentPortrait = () => current;

/** The centered square of a picked image, so a photo the system did not crop still fills the frame. */
export function centerSquare(width: number, height: number) {
  const side = Math.min(width, height);
  return { originX: Math.floor((width - side) / 2), originY: Math.floor((height - side) / 2), width: side, height: side };
}

/**
 * Opens the system photo picker (no permission prompt on current Android and iOS), crops to a square and
 * stores a 512 px JPEG. Returns null when the driver cancels.
 */
export async function pickPortraitPhoto(): Promise<Portrait | null> {
  /* eslint-disable @typescript-eslint/no-require-imports -- Native modules load on use, like the store above. */
  const picker = require('expo-image-picker') as typeof import('expo-image-picker');
  const { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
  /* eslint-enable @typescript-eslint/no-require-imports */
  const result = await picker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
  const asset = result.canceled ? null : result.assets?.[0];
  if (!asset) return null;
  const context = ImageManipulator.manipulate(asset.uri);
  if (asset.width > 0 && asset.height > 0 && asset.width !== asset.height) context.crop(centerSquare(asset.width, asset.height));
  const side = asset.width > 0 && asset.height > 0 ? Math.min(asset.width, asset.height) : photoSize;
  if (side > photoSize) context.resize({ width: photoSize, height: photoSize });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ base64: true, compress: 0.8, format: SaveFormat.JPEG });
  if (!saved.base64) throw new Error('no image data');
  return { kind: 'photo', jpegBase64: saved.base64 };
}

export const photoUri = (jpegBase64: string) => `data:image/jpeg;base64,${jpegBase64}`;
