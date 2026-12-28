// @vitest-environment jsdom
import { unzipSync, strFromU8 } from 'fflate';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolveTopicStyle } from '../../src/render';
import { buildSheetIndex, parseColor, shapeKind, toPx } from '../../src/render/style';
import type { Sheet, Theme, Topic } from '../../src/model/types';
import { createTopic } from '../../src/model/types';
import { emptyWorkbook, makeSheet } from './helpers';
import { describeFixtures } from '../helpers/fixtures';

interface RawStyle { id?: string; properties?: Record<string, string> }
interface RawTopic { id: string; title: string; style?: RawStyle; children?: { attached?: RawTopic[] } }

function loadMediation(sheetIndex = 0): Sheet {
  const files = unzipSync(new Uint8Array(readFileSync('test/fixtures/Mediation.xmind')));
  const raw = JSON.parse(strFromU8(files['content.json'] as Uint8Array)) as Array<{ rootTopic: RawTopic; theme: Record<string, unknown>; style?: RawStyle }>;
  const s = raw[sheetIndex] as (typeof raw)[number];
  const roles: Theme['roles'] = {};
  for (const [k, v] of Object.entries(s.theme)) {
    if (v && typeof v === 'object' && 'properties' in (v)) roles[k] = { properties: (v as RawStyle).properties ?? {}, extra: {} };
  }
  const conv = (t: RawTopic): Topic => {
    const topic = createTopic(t.title, { id: t.id, style: t.style?.properties ? { properties: t.style.properties, extra: {} } : undefined });
    topic.children.attached = (t.children?.attached ?? []).map(conv);
    return topic;
  };
  return makeSheet(conv(s.rootTopic), { theme: { roles, extra: {} }, style: s.style?.properties ? { properties: s.style.properties, extra: {} } : undefined });
}

describeFixtures(['Mediation'], 'resolveTopicStyle', () => {
  const sheet = loadMediation();
  const wb = emptyWorkbook(sheet);
  const root = sheet.rootTopic;

  it('uses theme role properties (Mediation central topic)', () => {
    const s = resolveTopicStyle(wb, sheet, root, 'central', false);
    expect(s.fill).toBe('#191959');
    expect(s.fontSize).toBeCloseTo(30, 1); // 30pt is drawn as 30px by XMind
    expect(s.fontWeight).toBe('500');
    expect(s.shape).toBe('roundedRect');
    expect(s.textColor).toBe('#ffffff'); // "inherited" -> contrast on the dark fill
  });

  it('topic style beats theme; "inherited" and 8-digit hex are handled', () => {
    const t = createTopic('x', { style: { properties: { 'svg:fill': '#FF000080', 'fo:font-size': '10pt', 'shape-class': 'org.xmind.topicShape.diamond', 'fo:color': 'inherited' }, extra: {} } });
    root.children.attached.push(t);
    const s = resolveTopicStyle(wb, sheet, t, 'main', false);
    expect(s.fill).toBe('rgba(255,0,0,0.502)');
    expect(s.fontSize).toBeCloseTo(10, 1);
    expect(s.shape).toBe('diamond');
    root.children.attached.pop();
  });

  it('branch colours come from multi-line-colors by main topic index (sheet 3 theme)', () => {
    const sheet = loadMediation(2);
    const wb = emptyWorkbook(sheet);
    const root = sheet.rootTopic;
    const colors = sheet.theme?.roles.map?.properties['multi-line-colors']?.split(' ') ?? [];
    expect(colors.length).toBeGreaterThan(1);
    const main = root.children.attached;
    expect(main.length).toBeGreaterThan(1);
    const idx = buildSheetIndex(sheet);
    const a = resolveTopicStyle(wb, sheet, main[0] as Topic, 'main', false);
    const b = resolveTopicStyle(wb, sheet, main[1] as Topic, 'main', false);
    expect(a.lineColor.toLowerCase()).toBe(colors[0]?.toLowerCase());
    expect(b.lineColor.toLowerCase()).toBe(colors[1]?.toLowerCase());
    const sub = (main[0] as Topic).children.attached[0];
    if (sub) {
      expect(idx.branch.get(sub.id)).toBe(0);
      expect(resolveTopicStyle(wb, sheet, sub, 'sub', false).lineColor.toLowerCase()).toBe(colors[0]?.toLowerCase());
    }
  });

  it('sheet.style overrides the theme map (multi-line-colors: none disables branch colours)', () => {
    const s2 = loadMediation(1);
    expect(buildSheetIndex(s2).map['multi-line-colors']).toBe('none');
  });

  it('falls back to Obsidian CSS variables without a theme', () => {
    const bare = makeSheet(createTopic('r'));
    const s = resolveTopicStyle(emptyWorkbook(bare), bare, bare.rootTopic, 'central', true);
    expect(s.fill).toContain('--interactive-accent');
    expect(s.textColor).toContain('--text-on-accent');
    const m = createTopic('m');
    bare.rootTopic.children.attached.push(m);
    const ms = resolveTopicStyle(emptyWorkbook(bare), bare, m, 'main', false);
    expect(ms.fill).toContain('--background-secondary');
    expect(ms.textColor).toContain('--text-normal');
  });

  it('parses units, colours and shape ids', () => {
    expect(toPx('14pt', 0)).toBeCloseTo(14, 1);
    expect(toPx('inherited', 7)).toBe(7);
    expect(parseColor('#abc')).toMatchObject({ r: 170, g: 187, b: 204, a: 1 });
    expect(shapeKind('org.xmind.topicShape.roundedRect')).toBe('roundedRect');
    expect(shapeKind('org.xmind.topicShape.nope')).toBeUndefined();
  });

  it('line-tapered from the map role', () => {
    const t = makeSheet(createTopic('r'), { theme: { roles: { map: { properties: { 'line-tapered': 'tapered' }, extra: {} } }, extra: {} } });
    expect(resolveTopicStyle(emptyWorkbook(t), t, t.rootTopic, 'central', false).tapered).toBe(true);
  });
});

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
