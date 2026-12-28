// @vitest-environment jsdom
import { unzipSync, strFromU8 } from 'fflate';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolveTopicStyle } from '../../src/render';
import { buildSheetIndex, parseColor, shapeKind, toPx } from '../../src/render/style';
import type { Sheet, Theme, Topic } from '../../src/model/types';
import { createTopic } from '../../src/model/types';
import { emptyWorkbook, makeSheet } from './helpers';

interface RawStyle { id?: string; properties?: Record<string, string> }
interface RawTopic { id: string; title: string; style?: RawStyle; children?: { attached?: RawTopic[] } }

describe('a theme that only sets the map', () => {
  it('keeps the default look of a map without a theme', async () => {
    const { resolveTopicStyle } = await import('../../src/render/style');
    const { createTopic } = await import('../../src/model/types');
    const root = createTopic('root', { id: 'root' });
    const main = createTopic('a', { id: 'a' });
    root.children.attached = [main];
    const sheet = { id: 's', title: 's', rootTopic: root, relationships: [], zones: [], extra: {}, theme: { roles: { map: { properties: { 'svg:fill': '#ffeedd' }, extra: {} } }, extra: {} } };
    const wb = { sheets: [sheet], attachments: new Map(), extra: {} } as never;
    expect(resolveTopicStyle(wb, sheet, main, 'main', false).lineClass).toBe('roundedElbow');
    expect(resolveTopicStyle(wb, sheet, root, 'central', false).lineClass).toBe('curve');
  });
});

describe('XMind 27 colour themes (no skeleton)', () => {
  it('picks the text colour like XMind: white up to a luminance of .3', async () => {
    const { contrastOn } = await import('../../src/render/style');
    for (const c of ['#F9423A', '#EB4758', '#E46D57', '#233ED9', '#C9184A', '#579360']) expect(contrastOn(c), c).toBe('#ffffff');
    for (const c of ['#FF6B6B', '#FF9F69', '#00BC7B', '#F2B807', '#FFB3C1', '#B6AD90']) expect(contrastOn(c), c).toBe('#1f1f1f');
  });

  it('draws the default skeleton: borderless main topics, underlined and tinted sub-topics', async () => {
    const { XMIND_COLOR_THEMES } = await import('../../src/features/xmind-color-themes');
    const { hasSkeleton, createTopic } = await import('../../src/model/types');
    const dawn = XMIND_COLOR_THEMES[0]!.theme;
    expect(hasSkeleton(dawn)).toBe(false);
    const root = createTopic('root', { id: 'root' });
    const main = createTopic('a', { id: 'a' });
    const sub = createTopic('a1', { id: 'a1' });
    const deep = createTopic('a11', { id: 'a11' });
    sub.children.attached = [deep];
    main.children.attached = [sub];
    root.children.attached = [main];
    const sheet = { id: 's', title: 's', rootTopic: root, relationships: [], zones: [], extra: {}, theme: dawn };
    const wb = { sheets: [sheet], attachments: new Map(), extra: {} } as never;
    const m = resolveTopicStyle(wb, sheet, main, 'main', false);
    expect(m.borderWidth).toBe(0);
    expect(m.fill?.toLowerCase()).toBe('#ff6b6b');
    expect(m.textColor).toBe('#1f1f1f');
    for (const t of [sub, deep]) {
      const s = resolveTopicStyle(wb, sheet, t, 'sub', false);
      expect(s.shape).toBe('underline');
      expect(s.filledUnderline).toBe(true);
      expect(s.borderColor?.toLowerCase()).toBe('#ff6b6b');
    }
    expect(resolveTopicStyle(wb, sheet, root, 'central', false).fontWeight).toBe('bold');
  });
});

describe('XMind colour theme presets', () => {
  it('lists the ten colourful and nine classic themes of XMind 27 in its order', async () => {
    const { XMIND_COLOR_THEMES } = await import('../../src/features/xmind-color-themes');
    expect(XMIND_COLOR_THEMES.filter((x) => !x.classic).map((x) => x.labelDe)).toEqual(['Dämmerung', 'Regenbogen', 'Energie', 'Tanzen', 'Code', 'Kimono', 'Inseln', 'Rosen', 'Minze', 'Grüner Tee']);
    expect(XMIND_COLOR_THEMES.filter((x) => x.classic).map((x) => x.labelDe)).toEqual(['Konstanz', 'Sahne', 'Blumen', 'Koralle', 'Herrlich', 'Champagner', 'Parfüm', 'ZEN', 'Groove']);
    for (const x of XMIND_COLOR_THEMES) {
      expect(x.theme.colorThemeId).toBe(x.theme.id);
      expect(x.theme.roles['map']?.properties['svg:fill']).toMatch(/^#[0-9a-f]{6}/i);
    }
  });
});
