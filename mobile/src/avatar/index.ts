// Pixel avatar for the driver card portrait: 2nd-B's generator (engine.js) and renderer
// (renderer.js), copied verbatim, behind a small typed API.

export type AvatarSpec = {
  v: 64;
  seed: string;
  type: 'human' | 'animal';
  skin: string;
  hairColor: string;
  eye: string;
  cloth: string;
  cloth2: string;
  fur: string;
  hair: string;
  acc: string;
  face: string;
  expr: string;
  species: string;
  /** Job uniform (hat, colors, extras); people only. */
  job: string | null;
  /** A chosen garment replaces the job uniform's torso; null keeps the uniform or the basic tee. */
  garmentId: string | null;
  wearUniform: boolean;
};

export type AvatarCategoryId =
  | 'hair' | 'face' | 'expression' | 'accessory' | 'job' | 'garment' | 'animal'
  | 'skin' | 'hairColor' | 'fur' | 'eye' | 'cloth' | 'cloth2';

/** id null is the "none" choice of a category: no job, the default outfit, or a person instead of an animal. */
export type AvatarOption = { id: string | null; label: string };

/** view: how an option is previewed. 'head' crops to the face, 'swatch' means the id is a #rrggbb color. */
export type AvatarCategory = {
  id: AvatarCategoryId;
  label: string;
  view: 'head' | 'full' | 'swatch';
  options: readonly AvatarOption[];
};

type Rect = [number, number, number, number, string];
type EngineItem = { id: string; ko: string; fur?: string[] };
type Engine = {
  HAIR: EngineItem[]; ACC: EngineItem[]; FACE: EngineItem[]; EXPR: EngineItem[];
  ANIMAL: EngineItem[]; JOB: EngineItem[]; GARMENT: EngineItem[];
  SKIN: string[]; HAIRC: string[]; EYEC: string[]; CLOTH: string[]; FUR: string[];
  spec: (seed: string) => unknown;
  ops: (spec: AvatarSpec) => Rect[];
};

// eslint-disable-next-line @typescript-eslint/no-require-imports -- Verbatim CommonJS copies, typed here.
const engine = require('./engine.js') as Engine;
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Verbatim CommonJS copies, typed here.
const renderer = require('./renderer.js') as { render: (ops: Rect[], size: number) => string };

// 2nd-B's default: the approved reference portrait (side part, glasses, smile, olive top).
const DEFAULT: AvatarSpec = Object.freeze({
  v: 64, seed: 'nova', type: 'human',
  skin: '#c98e5e', hairColor: '#2b211b', eye: '#3a2a1e', cloth: '#696949', cloth2: '#d97757', fur: '#8f98aa',
  hair: 'sidepart', acc: 'none', face: 'glasses', expr: 'smile', species: 'raccoon',
  job: null, garmentId: null, wearUniform: true,
});

const named = (items: EngineItem[]): AvatarOption[] => items.map(({ id, ko }) => ({ id, label: ko }));
const HAIR = named(engine.HAIR);
const FACE = named(engine.FACE);
const EXPR = named(engine.EXPR);
const ACC = named(engine.ACC);
const JOB = named(engine.JOB);
const GARMENT = named(engine.GARMENT);
const ANIMAL = named(engine.ANIMAL);
const NO_JOB: AvatarOption = { id: null, label: '직업 의상 없음' };
const HUMAN: AvatarOption = { id: null, label: '사람' };
const UNIFORM: AvatarOption = { id: null, label: '직업 기본 복장' };
const BASIC_TEE: AvatarOption = { id: null, label: '기본 티셔츠' };

const CLOTH_COLORS = [DEFAULT.cloth, ...engine.CLOTH];
const furColors = (species: string) => engine.ANIMAL.find(animal => animal.id === species)?.fur ?? engine.FUR;
const swatches = (label: string, colors: readonly string[]) =>
  colors.map((id, at): AvatarOption => ({ id, label: `${label} ${at + 1}번` }));
const SKIN = swatches('피부', engine.SKIN);
const HAIR_COLOR = swatches('머리색', engine.HAIRC);
const EYE = swatches('눈', engine.EYEC);
const CLOTH = swatches('옷 색', CLOTH_COLORS);
const CLOTH2 = swatches('포인트 색', CLOTH_COLORS);

type Field = 'hair' | 'face' | 'expr' | 'acc' | 'job' | 'garmentId' | 'species'
  | 'skin' | 'hairColor' | 'fur' | 'eye' | 'cloth' | 'cloth2';
type CategoryDef = Omit<AvatarCategory, 'options'> & {
  field: Field;
  /** Shown and applied for this avatar type only; choosing it switches to that type. */
  only?: AvatarSpec['type'];
  options: (spec: AvatarSpec) => readonly AvatarOption[];
};

const CATEGORIES: readonly CategoryDef[] = [
  { id: 'hair', label: '머리', field: 'hair', view: 'head', only: 'human', options: () => HAIR },
  { id: 'face', label: '얼굴 장식', field: 'face', view: 'head', only: 'human', options: () => FACE },
  { id: 'expression', label: '표정', field: 'expr', view: 'head', options: () => EXPR },
  { id: 'accessory', label: '소품', field: 'acc', view: 'full', options: () => ACC },
  { id: 'job', label: '직업 의상', field: 'job', view: 'full', only: 'human', options: () => [NO_JOB, ...JOB] },
  { id: 'garment', label: '옷', field: 'garmentId', view: 'full',
    options: spec => [spec.type === 'human' && spec.job ? UNIFORM : BASIC_TEE, ...GARMENT] },
  { id: 'animal', label: '동물', field: 'species', view: 'full', options: () => [HUMAN, ...ANIMAL] },
  { id: 'skin', label: '피부', field: 'skin', view: 'swatch', only: 'human', options: () => SKIN },
  { id: 'hairColor', label: '머리색', field: 'hairColor', view: 'swatch', only: 'human', options: () => HAIR_COLOR },
  { id: 'fur', label: '털색', field: 'fur', view: 'swatch', only: 'animal',
    options: spec => swatches('털색', furColors(spec.species)) },
  { id: 'eye', label: '눈', field: 'eye', view: 'swatch', options: () => EYE },
  { id: 'cloth', label: '옷 색', field: 'cloth', view: 'swatch', options: () => CLOTH },
  { id: 'cloth2', label: '포인트 색', field: 'cloth2', view: 'swatch', options: () => CLOTH2 },
];
const CATEGORY = Object.fromEntries(CATEGORIES.map(category => [category.id, category])) as
  Record<AvatarCategoryId, CategoryDef>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function choose(value: unknown, choices: readonly (string | null)[], fallback: string): string {
  const text = typeof value === 'string' ? value.toLowerCase() : null;
  return text !== null && choices.includes(text) ? text : fallback;
}

const ids = (options: readonly AvatarOption[]) => options.map(option => option.id);

/** Field by field: anything unknown falls back to the default, so a damaged value still draws. */
function resolve(raw: unknown): AvatarSpec {
  const value = isRecord(raw) ? raw : {};
  const seed = typeof value.seed === 'string' && value.seed.length > 0 && value.seed.length <= 100 &&
    !/[\x00-\x1f\x7f]/.test(value.seed) ? value.seed : DEFAULT.seed;
  const species = choose(value.species, ids(ANIMAL), DEFAULT.species);
  const fur = furColors(species);
  return {
    v: 64,
    seed,
    type: value.type === 'animal' ? 'animal' : 'human',
    skin: choose(value.skin, engine.SKIN, DEFAULT.skin),
    hairColor: choose(value.hairColor, engine.HAIRC, DEFAULT.hairColor),
    eye: choose(value.eye, engine.EYEC, DEFAULT.eye),
    cloth: choose(value.cloth, CLOTH_COLORS, DEFAULT.cloth),
    cloth2: choose(value.cloth2, CLOTH_COLORS, DEFAULT.cloth2),
    fur: choose(value.fur, fur, fur[0]),
    hair: choose(value.hair, ids(HAIR), DEFAULT.hair),
    acc: choose(value.acc, ids(ACC), DEFAULT.acc),
    face: choose(value.face, ids(FACE), DEFAULT.face),
    expr: choose(value.expr, ids(EXPR), DEFAULT.expr),
    species,
    job: choose(value.job, ids(JOB), '') || null,
    garmentId: choose(value.garmentId, ids(GARMENT), '') || null,
    wearUniform: typeof value.wearUniform === 'boolean' ? value.wearUniform : DEFAULT.wearUniform,
  };
}

export function defaultAvatarSpec(): AvatarSpec {
  return { ...DEFAULT };
}

/** Uses the engine's seeded generator, so the odds match 2nd-B (about 1 in 5 is an animal). */
export function randomAvatarSpec(random: () => number = Math.random): AvatarSpec {
  return resolve(engine.spec(Math.floor(random() * 0x100000000).toString(36)));
}

/** A stored avatar (object or JSON text). null when it is not an avatar at all; unknown fields fall back. */
export function parseAvatarSpec(raw: unknown): AvatarSpec | null {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  return isRecord(value) && value.v === 64 ? resolve(value) : null;
}

const RUN = /<rect x="(\d+)" y="(\d+)" width="(\d+)" height="1" fill="(#[0-9a-f]{6})"\/>/g;
// design/avatar-style-v2: chips show the head region, viewBox="12 0 40 40".
const HEAD = { left: 12, right: 52, bottom: 40 };

/**
 * The renderer emits one <rect> per same-color run (about 1,400 per portrait). Regrouping the
 * runs into one <path> per color draws exactly the same cells with about a third of the SVG
 * nodes, and neighbors of one color share a shape, so no anti-aliasing seam opens between them.
 * crop keeps only the head region and drops the cells outside it.
 */
export function renderAvatarSvg(spec: AvatarSpec, size: number, crop = false): string {
  const rects = renderer.render(engine.ops(resolve(spec)), 64);
  const paths = new Map<string, string[]>();
  for (const run of rects.matchAll(RUN)) {
    const row = Number(run[2]);
    let left = Number(run[1]);
    let right = left + Number(run[3]);
    if (crop) {
      if (row >= HEAD.bottom) continue;
      left = Math.max(left, HEAD.left);
      right = Math.min(right, HEAD.right);
      if (right <= left) continue;
    }
    const segment = 'M' + left + ' ' + row + 'h' + (right - left) + 'v1h-' + (right - left) + 'z';
    const path = paths.get(run[4]);
    if (path) path.push(segment);
    else paths.set(run[4], [segment]);
  }
  let body = '';
  paths.forEach((segments, fill) => { body += '<path d="' + segments.join('') + '" fill="' + fill + '"/>'; });
  const viewBox = crop ? `${HEAD.left} 0 ${HEAD.right - HEAD.left} ${HEAD.bottom}` : '0 0 64 64';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${size}" height="${size}" ` +
    `shape-rendering="crispEdges">${body}</svg>`;
}

/** The categories that apply to this avatar's type, in display order. */
export function avatarCategories(spec: AvatarSpec): AvatarCategory[] {
  return CATEGORIES.filter(category => !category.only || category.only === spec.type)
    .map(({ id, label, view, options }) => ({ id, label, view, options: options(spec) }));
}

export function applyAvatarOption(spec: AvatarSpec, category: AvatarCategoryId, id: string | null): AvatarSpec {
  if (category === 'animal') {
    return resolve(id === null ? { ...spec, type: 'human' } : { ...spec, type: 'animal', species: id });
  }
  const { field, only } = CATEGORY[category];
  const change: Partial<AvatarSpec> = { [field]: id, type: only ?? spec.type };
  // As in 2nd-B: a chosen garment wins over the job uniform; clearing it puts the uniform back.
  if (field === 'garmentId') change.wearUniform = id === null;
  return resolve({ ...spec, ...change });
}

export function isAvatarOptionSelected(spec: AvatarSpec, category: AvatarCategoryId, id: string | null): boolean {
  if (category === 'animal') return id === null ? spec.type === 'human' : spec.type === 'animal' && spec.species === id;
  return spec[CATEGORY[category].field] === id;
}

/** Short Korean description for the portrait's accessibility label, e.g. "사람, 사이드파트, 안경, 미소". */
export function describeAvatar(raw: AvatarSpec): string {
  const spec = resolve(raw);
  const label = (options: AvatarOption[], id: string | null) => options.find(option => option.id === id)?.label;
  const who = spec.type === 'animal'
    ? [label(ANIMAL, spec.species)]
    : ['사람', label(HAIR, spec.hair), spec.face !== 'none' && label(FACE, spec.face), label(JOB, spec.job)];
  return [...who, label(EXPR, spec.expr), spec.acc !== 'none' && label(ACC, spec.acc), label(GARMENT, spec.garmentId)]
    .filter(Boolean).join(', ');
}
