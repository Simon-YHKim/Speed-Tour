/// <reference types="node" />
import { describe, expect, it, jest } from '@jest/globals';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { act } from 'react';
import { createRoot } from 'test-renderer';

import { AvatarStudio } from './AvatarStudio';
import {
  applyAvatarOption, avatarCategories, defaultAvatarSpec, describeAvatar, isAvatarOptionSelected, parseAvatarSpec,
  randomAvatarSpec, renderAvatarSvg, type AvatarSpec,
} from './index';

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

type Rect = [number, number, number, number, string];
// eslint-disable-next-line @typescript-eslint/no-require-imports -- The upstream pair is the reference here.
const engine = require('./engine.js') as { ops: (spec: AvatarSpec) => Rect[] };
// eslint-disable-next-line @typescript-eslint/no-require-imports -- The upstream pair is the reference here.
const renderer = require('./renderer.js') as { render: (ops: Rect[], size: number) => string };

/** The 64 × 64 cell colors ('' = empty), one row per line, as drawn by the upstream <rect> runs. */
function rectCells(svg: string, crop = false) {
  const cells: string[] = Array(64 * 64).fill('');
  for (const [, x, y, width, fill] of svg.matchAll(/<rect x="(\d+)" y="(\d+)" width="(\d+)" height="1" fill="([^"]+)"\/>/g)) {
    for (let at = Number(x); at < Number(x) + Number(width); at++) {
      if (!crop || (at >= 12 && at < 52 && Number(y) < 40)) cells[Number(y) * 64 + at] = fill;
    }
  }
  return grid(cells);
}

/** The same picture from renderAvatarSvg's paths; a cell drawn twice fails. */
function pathCells(svg: string) {
  const cells: string[] = Array(64 * 64).fill('');
  for (const [, d, fill] of svg.matchAll(/<path d="([^"]+)" fill="([^"]+)"\/>/g)) {
    for (const [, x, y, width] of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)) {
      for (let at = Number(x); at < Number(x) + Number(width); at++) {
        if (cells[Number(y) * 64 + at]) throw new Error(`cell ${at},${y} drawn twice`);
        cells[Number(y) * 64 + at] = fill;
      }
    }
  }
  return grid(cells);
}

const grid = (cells: string[]) => Array.from({ length: 64 }, (_, row) => cells.slice(row * 64, row * 64 + 64).join(',')).join('\n');

/** Every option of every category, tried on a person and on an animal. */
function everyOption() {
  const animal = applyAvatarOption(defaultAvatarSpec(), 'animal', 'cat');
  return [defaultAvatarSpec(), animal].flatMap(base => avatarCategories(base).flatMap(category =>
    category.options.map(option => ({
      name: `${base.type} ${category.id} ${option.id}`,
      spec: applyAvatarOption(base, category.id, option.id),
      head: category.view === 'head',
    }))));
}

describe('copied generator', () => {
  it.each(['engine.js', 'renderer.js'])('%s is still the 2nd-B file byte for byte', file => {
    const source = readFileSync(path.join(__dirname, file));
    const blob = /git blob ([0-9a-f]{40})/.exec(source.toString('utf8'))?.[1];
    const body = source.subarray(source.indexOf('\n', source.indexOf('/* eslint-disable')) + 1);
    expect(createHash('sha1').update(`blob ${body.length}\0`).update(body).digest('hex')).toBe(blob);
  });

  it('keeps the 2nd-B catalog sizes and Korean names', () => {
    const counts = (spec: AvatarSpec) => Object.fromEntries(avatarCategories(spec)
      .map(category => [category.id, category.options.filter(option => option.id !== null).length]));
    expect(counts(defaultAvatarSpec())).toMatchObject({
      hair: 24, accessory: 20, face: 14, expression: 10, animal: 26, job: 44, garment: 6,
      skin: 10, hairColor: 16, eye: 8, cloth: 17, cloth2: 17,
    });
    const hair = avatarCategories(defaultAvatarSpec()).find(category => category.id === 'hair')!;
    expect(hair.options.find(option => option.id === 'sidepart')!.label).toBe('사이드파트');
    expect(describeAvatar(defaultAvatarSpec())).toBe('사람, 사이드파트, 안경, 미소');
  });
});

describe('renderAvatarSvg', () => {
  it('draws the default portrait on the 64-cell grid, the same every time', () => {
    const svg = renderAvatarSvg(defaultAvatarSpec(), 128);
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 64 64" width="128" height="128" shape-rendering="crispEdges"><path d="M/);
    expect(svg.endsWith('</svg>')).toBe(true);
    expect(renderAvatarSvg(defaultAvatarSpec(), 128)).toBe(svg);
    expect(renderAvatarSvg(defaultAvatarSpec(), 64, true)).toMatch(/viewBox="12 0 40 40"/);
  });

  it('renders every option of every category as its chip does', () => {
    const options = everyOption();
    expect(options.length).toBeGreaterThan(300);
    for (const { spec, head } of options) expect(renderAvatarSvg(spec, 64, head)).toMatch(/^<svg [^>]+>(<path d="M[^"]+" fill="#[0-9a-f]{6}"\/>)+<\/svg>$/);
  }, 20_000);

  it('paints exactly the upstream cells, whole and cropped to the head', () => {
    // Regrouping does not depend on the spec, so every sixth option is enough.
    const sample = everyOption().filter((_, at) => at % 6 === 0);
    expect(sample.length).toBeGreaterThan(50);
    for (const { name, spec } of sample) {
      const upstream = renderer.render(engine.ops(spec), 64);
      expect(`${name}\n${pathCells(renderAvatarSvg(spec, 64))}`).toBe(`${name}\n${rectCells(upstream)}`);
      expect(`${name}\n${pathCells(renderAvatarSvg(spec, 64, true))}`).toBe(`${name}\n${rectCells(upstream, true)}`);
    }
  }, 20_000);

  it('keeps a chosen garment over the job uniform whatever wearUniform says', () => {
    const manual = { ...defaultAvatarSpec(), garmentId: 'jacket', job: 'chef', wearUniform: true };
    expect(renderAvatarSvg({ ...manual, wearUniform: false }, 64)).toBe(renderAvatarSvg(manual, 64));
  });
});

describe('parseAvatarSpec', () => {
  it('reads nothing, garbage and foreign values as no avatar', () => {
    for (const raw of [null, undefined, '', '{not json', 'null', 42, [], {}, { v: 16, hair: 'short' }, '"text"']) {
      expect(parseAvatarSpec(raw)).toBeNull();
    }
  });

  it('round-trips a saved avatar as an object or as JSON text', () => {
    const spec = applyAvatarOption(applyAvatarOption(defaultAvatarSpec(), 'job', 'firefighter'), 'garment', 'hoodie');
    expect(parseAvatarSpec(spec)).toEqual(spec);
    expect(parseAvatarSpec(JSON.stringify(spec))).toEqual(spec);
    expect(parseAvatarSpec(JSON.stringify(defaultAvatarSpec()))).toEqual(defaultAvatarSpec());
  });

  it('falls back field by field for unknown ids and colors (2nd-B expectations)', () => {
    const spec = parseAvatarSpec({
      ...defaultAvatarSpec(), hair: 'no-such-hair', face: 'no-such-face', cloth: 'url(js)', skin: '#abcdef',
      garmentId: 'unknown', job: 'unknown', seed: 'bad\nseed', type: 'robot', wearUniform: 'yes',
    })!;
    expect(spec).toMatchObject({
      hair: 'sidepart', face: 'glasses', cloth: '#696949', skin: '#c98e5e', garmentId: null, job: null,
      seed: 'nova', type: 'human', wearUniform: true,
    });
    expect(parseAvatarSpec({ ...defaultAvatarSpec(), type: 'animal', species: 'pig', fur: '#2b211b' })!.fur).toBe('#f0b8c4');
    expect(parseAvatarSpec({ v: 64, hair: 'SHORT', skin: '#F7DCC0' })).toMatchObject({ hair: 'short', skin: '#f7dcc0' });
  });
});

describe('options', () => {
  it('switches between a person and an animal through the animal category only', () => {
    const cat = applyAvatarOption({ ...defaultAvatarSpec(), hair: 'short' }, 'animal', 'cat');
    expect(cat).toMatchObject({ type: 'animal', species: 'cat', hair: 'short' });
    expect(isAvatarOptionSelected(cat, 'animal', 'cat')).toBe(true);
    expect(isAvatarOptionSelected(cat, 'animal', null)).toBe(false);
    expect(avatarCategories(cat).map(category => category.id))
      .toEqual(['expression', 'accessory', 'garment', 'animal', 'fur', 'eye', 'cloth', 'cloth2']);
    expect(applyAvatarOption(cat, 'animal', null)).toMatchObject({ type: 'human', hair: 'short' });
  });

  it('names the outfit choice after the job and puts the uniform back when it is cleared', () => {
    const garment = (spec: AvatarSpec) => avatarCategories(spec).find(category => category.id === 'garment')!.options[0];
    expect(garment(defaultAvatarSpec())).toEqual({ id: null, label: '기본 티셔츠' });
    const chef = applyAvatarOption(defaultAvatarSpec(), 'job', 'chef');
    expect(garment(chef)).toEqual({ id: null, label: '직업 기본 복장' });
    const hoodie = applyAvatarOption(chef, 'garment', 'hoodie');
    expect(hoodie).toMatchObject({ garmentId: 'hoodie', wearUniform: false });
    expect(applyAvatarOption(hoodie, 'garment', null)).toMatchObject({ garmentId: null, wearUniform: true, job: 'chef' });
  });

  it('makes random avatars that are valid and repeatable for the same random source', () => {
    const lcg = (seed: number) => () => (seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32;
    expect(randomAvatarSpec(lcg(7))).toEqual(randomAvatarSpec(lcg(7)));
    const next = lcg(1);
    const made = Array.from({ length: 60 }, () => randomAvatarSpec(next));
    for (const spec of made) expect(parseAvatarSpec(JSON.stringify(spec))).toEqual(spec);
    expect(made.some(spec => spec.type === 'animal')).toBe(true);
    expect(new Set(made.map(spec => spec.hair)).size).toBeGreaterThan(5);
  });
});

describe('AvatarStudio', () => {
  // Each mounted chip is a few hundred SVG nodes, which a development-mode test render draws slowly.
  type Node = { props: Record<string, unknown>; children: unknown[] };
  const open = async (initial?: AvatarSpec | null) => {
    const root = createRoot();
    const onSave = jest.fn<(spec: AvatarSpec) => void>();
    const onCancel = jest.fn();
    await act(async () => root.render(<AvatarStudio initial={initial} onSave={onSave} onCancel={onCancel} />));
    const pressable = (label: string) => root.container.queryAll((n: Node) =>
      n.props.accessibilityLabel === label && typeof n.props.onClick === 'function')[0];
    const tap = (label: string) => act(async () => { (pressable(label)!.props.onClick as () => void)(); });
    const preview = () => root.container.queryAll((n: Node) => n.props.accessibilityRole === 'image' &&
      String(n.props.accessibilityLabel).startsWith('아바타 미리보기, '))[0]?.props.accessibilityLabel;
    return { root, onSave, onCancel, pressable, tap, preview };
  };

  it('changes the preview with each choice and saves the result', async () => {
    const { root, onSave, onCancel, pressable, tap, preview } = await open();
    try {
      expect(preview()).toBe('아바타 미리보기, 사람, 사이드파트, 안경, 미소');
      await tap('숏컷');
      expect(preview()).toBe('아바타 미리보기, 사람, 숏컷, 안경, 미소');
      expect(pressable('숏컷')!.props.accessibilityState).toMatchObject({ selected: true });
      await tap('단발');
      expect(preview()).toBe('아바타 미리보기, 사람, 단발, 안경, 미소');
      expect(pressable('숏컷')!.props.accessibilityState).toMatchObject({ selected: false });

      await tap('동물');
      await tap('고양이');
      expect(preview()).toBe('아바타 미리보기, 고양이, 미소');
      expect(pressable('머리')).toBeUndefined();

      await tap('저장');
      expect(onSave).toHaveBeenCalledTimes(1);
      const saved = onSave.mock.calls[0][0];
      expect(saved).toMatchObject({ type: 'animal', species: 'cat', hair: 'bob' });
      expect(parseAvatarSpec(JSON.stringify(saved))).toEqual(saved);
      await tap('취소');
      expect(onCancel).toHaveBeenCalledTimes(1);
    } finally {
      await act(async () => root.unmount());
    }
  }, 20_000);

  it('opens a damaged saved avatar with defaults and keeps a random one valid', async () => {
    const damaged = { v: 64, hair: 'gone', type: 'animal', species: 'cat' } as unknown as AvatarSpec;
    const { root, onSave, pressable, tap, preview } = await open(damaged);
    try {
      expect(preview()).toBe('아바타 미리보기, 고양이, 미소');
      expect(pressable('고양이')!.props.accessibilityState).toMatchObject({ selected: true });
      await tap('무작위');
      await tap('저장');
      const saved = onSave.mock.calls[0][0];
      expect(parseAvatarSpec(saved)).toEqual(saved);
    } finally {
      await act(async () => root.unmount());
    }
  }, 20_000);
});
