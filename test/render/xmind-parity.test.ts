// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createSheetRenderer, exportSvg, resolveTopicStyle } from '../../src/render';
import { layoutContent } from '../../src/render/content';
import { bracePath, shapePath } from '../../src/render/shapes';
import { buildSheetIndex, shapeKind } from '../../src/render/style';
import type { Theme } from '../../src/model/types';
import { createTopic } from '../../src/model/types';
import { emptyLayout, emptyWorkbook, fakeWidth, makeSheet, place } from './helpers';

const sub = (title: string, extra = {}) => createTopic(title, extra);

function content(title: string, role: 'central' | 'main' | 'sub', width = fakeWidth, partial = {}, props: Record<string, string> = {}) {
  const topic = createTopic(title, partial);
  const sheet = makeSheet(topic, { theme: { roles: { [`${role === 'sub' ? 'sub' : role === 'main' ? 'main' : 'central'}Topic`]: { properties: props, extra: {} } }, extra: {} } });
  const style = resolveTopicStyle(emptyWorkbook(sheet), sheet, topic, role, false);
  return layoutContent({ topic, role, style }, width);
}

describe('title wrapping', () => {
  it('breaks only between words, and cuts a word wider than the limit in the central topic', () => {
    const c = content('Planen Sie eine große Technologiekonferenz', 'central');
    const lines = c.lines.map((l) => l.line.pieces.map((p) => p.text).join(''));
    for (const l of lines) for (const word of l.split(' ')) expect('Planen Sie eine große Technologiekonferenz'.split(' ')).toContain(word);
    expect(lines.length).toBeGreaterThan(1);
    // 20 chars at 40px * 0.5 = 400 wide: the central topic is 300 wide at most, so XMind cuts the word (Geschäftsplan.xmind: "GESCHÄFTS" / "PLAN")
    const wide = content('Technologiekonferenz', 'central', (t, f) => fakeWidth(t, f) * 2);
    expect(wide.lines.length).toBeGreaterThan(1);
    // other topics keep a long word whole and grow the box
    const sub = content('Technologiekonferenz', 'sub', (t, f) => fakeWidth(t, f) * 2);
    expect(sub.lines).toHaveLength(1);
  });
  it('applies uppercase before measuring', () => {
    // uppercase letters are twice as wide here: "ab cd" fits one line, "AB CD" must wrap
    const w = (t: string): number => [...t].reduce((s, ch) => s + (ch === ch.toUpperCase() && ch !== ' ' ? 120 : 40), 0);
    const plain = content('ab cd', 'sub', w);
    const upper = content('ab cd', 'sub', w, {}, { 'fo:text-transform': 'uppercase' });
    expect(plain.lines).toHaveLength(1);
    expect(upper.lines).toHaveLength(2);
    expect(upper.lines[0]!.line.pieces[0]!.text).toBe('AB');
  });
  it('wide titles of the sample stay on one line (sub 400px)', () => {
    expect(content('Besuche der kurzgelisteten Veranstaltungsorte', 'sub', (t, f) => fakeWidth(t, f) * 0.9).lines).toHaveLength(1);
  });
});

describe('numbering', () => {
  it('uses the "." suffix and joins tiered numbers', () => {
    const root = createTopic('r');
    const a = createTopic('a', { numbering: { format: 'numeral-arabic', tiered: true, extra: {} } });
    const b = createTopic('b', { numbering: { format: 'numeral-arabic', tiered: true, extra: {} } });
    const a1 = createTopic('a1', { numbering: { format: 'numeral-arabic', tiered: true, extra: {} } });
    const a2 = createTopic('a2', { numbering: { tiered: false, extra: {} } });
    a.children.attached.push(a1, a2);
    root.children.attached.push(a, b);
    const idx = buildSheetIndex(makeSheet(root));
    expect(idx.numbering.get(a.id)).toBe('1.');
    expect(idx.numbering.get(b.id)).toBe('2.');
    expect(idx.numbering.get(a1.id)).toBe('1.1.');
    expect(idx.numbering.has(a2.id)).toBe(false);
  });
  it('knows the four patterns of XMind 27 and numbers nothing else', () => {
    const numbers = (format: string): Array<string | undefined> => {
      const root = createTopic('r');
      const kids = [1, 2, 3, 4].map((n) => createTopic(`k${n}`, { numbering: { format, tiered: false, extra: {} } }));
      root.children.attached.push(...kids);
      const idx = buildSheetIndex(makeSheet(root));
      return kids.map((k) => idx.numbering.get(k.id));
    };
    expect(numbers('numeral-arabic')).toEqual(['1.', '2.', '3.', '4.']);
    expect(numbers('alphabet-lowercase')).toEqual(['a.', 'b.', 'c.', 'd.']);
    expect(numbers('alphabet-uppercase')).toEqual(['A.', 'B.', 'C.', 'D.']);
    expect(numbers('numeral-roman')).toEqual(['I.', 'II.', 'III.', 'IV.']);
    expect(numbers('lowercase-alpha')).toEqual([undefined, undefined, undefined, undefined]);
  });
  it('keeps an explicit suffix', () => {
    const root = createTopic('r', { numbering: { format: 'org.xmind.numbering.arabic', suffix: ')', extra: {} } });
    root.children.attached.push(createTopic('x'));
    expect(buildSheetIndex(makeSheet(root)).numbering.get(root.children.attached[0]!.id)).toBe('1)');
  });
});

function renderOne(topic: ReturnType<typeof createTopic>, role: 'central' | 'main' | 'sub', props: Record<string, string> = {}, sheetProps: Partial<Parameters<typeof makeSheet>[1]> = {}) {
  const root = createTopic('Root');
  root.children.attached.push(topic);
  const sheet = makeSheet(root, { theme: { roles: { [`${role}Topic`]: { properties: props, extra: {} } }, extra: {} }, ...sheetProps });
  const layout = emptyLayout();
  place(layout.topics, root, 'central', 0, 0, 0, 100, 40);
  place(layout.topics, topic, role, 1, 200, 0, 200, 40, root.id);
  const r = createSheetRenderer(document, { measureText: fakeWidth });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  r.render(svg, emptyWorkbook(sheet), sheet, layout, { resolveResource: () => undefined, readOnly: true, dark: true });
  return { svg, el: svg.querySelector(`[data-topic-id="${topic.id}"]`)!, root };
}

describe('task status', () => {
  it('draws a rounded square on boxed topics; done is filled with a check', () => {
    const todoMain = renderOne(createTopic('m', { task: { status: 'todo', extra: {} } }), 'main').el;
    expect(todoMain.querySelector('.mw-task-todo rect')).not.toBeNull();
    const todoSub = renderOne(createTopic('s', { task: { status: 'todo', extra: {} } }), 'sub').el;
    expect(todoSub.querySelector('.mw-task-todo rect')).not.toBeNull();
    expect(todoSub.querySelector('.mw-task-todo circle')).toBeNull();
    const done = renderOne(createTopic('s', { task: { status: 'done', extra: {} } }), 'sub').el;
    expect(done.querySelector('.mw-task-done path')).not.toBeNull();
  });
  it('shows the share of finished sub-tasks on a task that has some', () => {
    const task = (status: string) => ({ status, extra: {} });
    const children = { ...createTopic('x').children, attached: [createTopic('a', { task: task('done') }), createTopic('b', { task: task('todo') })] };
    const c = content('p', 'main', fakeWidth, { task: task('todo'), children });
    expect(c.markers[0]?.progress).toBe(0.5);
    expect(c.markers[0]?.checkbox).toBeUndefined();
  });
  it('keeps the checked box of a finished task that has open sub-tasks', () => {
    const task = (status: string) => ({ status, extra: {} });
    const children = { ...createTopic('x').children, attached: [createTopic('a', { task: task('todo') })] };
    const c = content('p', 'main', fakeWidth, { task: task('done'), children });
    expect(c.markers[0]?.checkbox?.done).toBe(true);
  });
  it('draws a circle on a main topic without a box and a square on a sub topic without one', () => {
    const task = { status: 'todo', extra: {} };
    expect(content('m', 'main', fakeWidth, { task }, { 'shape-class': 'org.xmind.topicShape.underline' }).markers[0]?.checkbox?.shape).toBe('circle');
    expect(content('m', 'main', fakeWidth, { task }, { 'shape-class': 'org.xmind.topicShape.doubleUnderline' }).markers[0]?.checkbox?.shape).toBe('circle');
    expect(content('s', 'sub', fakeWidth, { task }, { 'shape-class': 'org.xmind.topicShape.underline' }).markers[0]?.checkbox?.shape).toBe('square');
  });
  it('sits between the number and the title', () => {
    const c = content('t', 'main', fakeWidth, { task: { status: 'todo', extra: {} } });
    expect(c.markers[0]?.checkbox?.shape).toBe('square');
    const withNum = layoutContent({ topic: createTopic('t', { task: { status: 'todo', extra: {} } }), role: 'main', style: resolveTopicStyle(emptyWorkbook(makeSheet(createTopic('x'))), makeSheet(createTopic('x')), createTopic('t'), 'main', false), numbering: '1.' }, fakeWidth);
    expect(withNum.numbering!.x).toBeLessThan(withNum.markers[0]!.x);
    expect(withNum.markers[0]!.x).toBeLessThan(withNum.lines[0]!.x);
  });
});

describe('topic shapes', () => {
  const theme = (shape: string) => ({ 'shape-class': shape, 'line-color': '#ff0000', 'line-width': '2pt', 'svg:fill': '#00ff00', 'fill-pattern': 'solid' });
  it('maps every shape-class used by the fixtures', () => {
    expect(shapeKind('org.xmind.topicShape.underline')).toBe('underline');
    expect(shapeKind('org.xmind.topicShape.doubleunderline')).toBe('doubleUnderline');
    expect(shapeKind('org.xmind.topicShape.roundedRect')).toBe('roundedRect');
  });
  it('underline draws only the line, no fill, in the line colour', () => {
    const p = renderOne(createTopic('u'), 'sub', theme('org.xmind.topicShape.underline')).el.querySelector('.mw-shape')!;
    expect(p.getAttribute('fill')).toBe('none');
    expect(p.getAttribute('stroke')).toBe('#ff0000');
    expect(p.getAttribute('d')?.match(/M/g)).toHaveLength(1);
  });
  it('doubleunderline draws two lines and no box', () => {
    const p = renderOne(createTopic('u'), 'main', theme('org.xmind.topicShape.doubleunderline')).el.querySelector('.mw-shape')!;
    expect(p.getAttribute('fill')).toBe('none');
    expect(p.getAttribute('d')?.match(/M/g)).toHaveLength(2);
    expect(shapePath('doubleUnderline', 100, 40, false, 3)).toBe('M0 40H100M0 34H100');
  });
});

describe('line colour and background', () => {
  const theme = { roles: { mainTopic: { properties: { 'line-color': 'inherited' }, extra: {} }, centralTopic: { properties: { 'line-color': '#191959' }, extra: {} } }, extra: {} } as Theme;
  it('falls back to the central topic line colour when nothing else is set', () => {
    const root = createTopic('r');
    const t = createTopic('m');
    root.children.attached.push(t);
    const sheet = makeSheet(root, { theme });
    expect(resolveTopicStyle(emptyWorkbook(sheet), sheet, t, 'main', true).lineColor).toBe('#191959');
  });
  it('sheet style multi-line-colors "none" beats the theme list; otherwise branches get their colour', () => {
    const root = createTopic('r');
    const t0 = createTopic('m0');
    const t1 = createTopic('m1');
    root.children.attached.push(t0, t1);
    const th = { ...theme, roles: { ...theme.roles, map: { properties: { 'multi-line-colors': '#111111 #222222' }, extra: {} } } } as Theme;
    const withList = makeSheet(root, { theme: th });
    expect(resolveTopicStyle(emptyWorkbook(withList), withList, t1, 'main', true).lineColor).toBe('#222222');
    const none = makeSheet(root, { theme: th, style: { properties: { 'multi-line-colors': 'none' }, extra: {} } });
    expect(resolveTopicStyle(emptyWorkbook(none), none, t1, 'main', true).lineColor).toBe('#191959');
  });
  it('paints the sheet background so theme line colours stay readable on a dark host', () => {
    const { svg } = renderOne(createTopic('m'), 'main', {}, { theme: { roles: { map: { properties: { 'svg:fill': '#FFFFFF' }, extra: {} } }, extra: {} } });
    expect(svg.style.backgroundColor).not.toBe('');
    const sheet = makeSheet(createTopic('r'), { theme: { roles: { map: { properties: { 'svg:fill': '#8CB5FF' }, extra: {} } }, extra: {} } });
    const layout = emptyLayout();
    place(layout.topics, sheet.rootTopic, 'central', 0, 0, 0, 100, 40);
    expect(exportSvg(emptyWorkbook(sheet), sheet, layout, { doc: document, measureText: fakeWidth })).toContain('fill="#8CB5FF"');
  });
});

describe('curly brace', () => {
  it('draws a tip towards the parent and mirrors for left braces', () => {
    const right = bracePath({ x: 90, y: 50 }, { x: 100, y: 0 }, { x: 100, y: 100 });
    expect(right).toMatch(/^M112 0Q100 0 100 12V38Q100 50 90 50Q100 50 100 62V88Q100 100 112 100$/);
    const left = bracePath({ x: 110, y: 50 }, { x: 100, y: 0 }, { x: 100, y: 100 });
    expect(left.startsWith('M88 0')).toBe(true);
  });
});

describe('labels', () => {
  it('hang below the box: the box keeps its size, the extra height is reported as `below`', () => {
    const r = createSheetRenderer(document, { measureText: fakeWidth });
    const plain = r.measure(sub('Überblick'), 'sub');
    const labelled = r.measure(sub('Überblick', { labels: ['Wichtig'] }), 'sub');
    expect(labelled.height).toBe(plain.height);
    expect(labelled.below).toBeGreaterThan(10);
    expect(plain.below).toBe(0);
  });
});

describe('theme colour mode "multi line colours" (Zeitmanagement.xmind)', () => {
  const theme = {
    roles: {
      map: { properties: { 'multi-line-colors': '#FF6B6B #FF9F69 #97D3B6' }, extra: {} },
      mainTopic: { properties: { 'svg:fill': 'inherited', 'fill-pattern': 'solid' }, extra: {} },
      subTopic: { properties: { 'svg:fill': 'inherited', 'fill-pattern': 'none' }, extra: {} },
      importantTopic: { properties: { 'svg:fill': '#7F00AC', 'fill-pattern': 'solid', 'fo:font-weight': 'bold' }, extra: {} },
    },
    extra: {},
  } as unknown as Theme;
  const root = sub('r');
  const a = sub('a');
  const b = sub('b');
  const b1 = sub('b1');
  const b2 = sub('b2', { extra: { class: 'importantTopic' } });
  b.children.attached = [b1];
  b1.children.attached = [b2];
  root.children.attached = [a, b];
  const sheet = makeSheet(root, { theme });
  const wb = emptyWorkbook(sheet);

  it('main topics take the colour of their branch', () => {
    expect(resolveTopicStyle(wb, sheet, a, 'main', false).fill).toBe('#FF6B6B');
    expect(resolveTopicStyle(wb, sheet, b, 'main', false).fill).toBe('#FF9F69');
  });
  it('topics right below a main topic get a light tint, deeper ones none', () => {
    expect(resolveTopicStyle(wb, sheet, b1, 'sub', false).fill).toMatch(/^#[0-9a-f]{6}$/);
    expect(resolveTopicStyle(wb, sheet, b2, 'sub', false).fill).toBe('#7F00AC');
  });
  it('a topic class picks the matching theme role', () => {
    const s = resolveTopicStyle(wb, sheet, b2, 'sub', false);
    expect(s.fontWeight).toBe('bold');
  });
});

describe('screenshot parity (Xmind2 sample files)', () => {
  it('cuts a word wider than a fixed topic width at the edge, as XMind does ("AUFNAH" / "ME")', () => {
    const fixed = content('AUFNAHME', 'sub', fakeWidth, { customWidth: 40 });
    const texts = fixed.lines.map((l) => l.line.pieces.map((p) => p.text).join(''));
    expect(texts.length).toBeGreaterThan(1);
    expect(texts.join('')).toBe('AUFNAHME');
  });

  it('shows the title when the rich text no longer says the same', () => {
    const t = createTopic('Frühstück', { titleSpans: [{ text: 'BREAKFAST' }] });
    const style = resolveTopicStyle(emptyWorkbook(makeSheet(t)), makeSheet(t), t, 'sub', false);
    const c = layoutContent({ topic: t, role: 'sub', style }, fakeWidth);
    expect(c.lines.map((l) => l.line.pieces.map((p) => p.text).join('')).join('')).toBe('Frühstück');
  });

  it('puts an image with align left/right beside the text, and smaller than a top image', () => {
    const style = (t: ReturnType<typeof createTopic>) => resolveTopicStyle(emptyWorkbook(makeSheet(t)), makeSheet(t), t, 'sub', false);
    const mk = (align: string) => {
      const t = createTopic('Text', { image: { src: 'xap:a.png', align, extra: {} } });
      return layoutContent({ topic: t, role: 'sub', style: style(t), imageSize: { width: 240, height: 240 } }, fakeWidth);
    };
    const left = mk('left');
    const right = mk('right');
    const top = mk('top');
    const textX = (c: typeof left) => c.lines[0]!.x;
    expect(left.image!.x).toBeLessThan(textX(left));
    expect(right.image!.x).toBeGreaterThan(textX(right));
    expect(left.image!.width).toBeLessThanOrEqual(120);
    expect(left.height).toBeLessThan(top.height);
  });

  it('theme levelN styles apply from level 3 down; a floating topic counts as level 2', () => {
    const theme = {
      roles: {
        subTopic: { properties: { 'svg:fill': '#111111' }, extra: {} },
        level3: { properties: { 'svg:fill': '#B4F2FD', 'fill-pattern': 'solid' }, extra: {} },
        level4: { properties: { 'svg:fill': 'none' }, extra: {} },
      },
      extra: {},
    } as unknown as Theme;
    const root = sub('r');
    const a = sub('a');
    const a1 = sub('a1');
    const a2 = sub('a2');
    const a3 = sub('a3');
    const head = sub('head');
    const item = sub('item');
    const note = sub('note');
    a.children.attached = [a1];
    a1.children.attached = [a2];
    a2.children.attached = [a3];
    head.children.attached = [item];
    item.children.attached = [note];
    root.children.attached = [a];
    root.children.detached = [head];
    const sheet = makeSheet(root, { theme });
    const wb = emptyWorkbook(sheet);
    expect(resolveTopicStyle(wb, sheet, a1, 'sub', false).fill).toBe('#111111');
    expect(resolveTopicStyle(wb, sheet, a2, 'sub', false).fill).toBe('#B4F2FD');
    expect(resolveTopicStyle(wb, sheet, a3, 'sub', false).fill).toBeNull();
    expect(resolveTopicStyle(wb, sheet, item, 'sub', false).fill).toBe('#B4F2FD');
    expect(resolveTopicStyle(wb, sheet, note, 'sub', false).fill).toBeNull();
  });

  it('a fully transparent fill is no fill: text follows the map background', () => {
    const t = sub('t');
    const s = renderOne(t, 'sub', { 'svg:fill': '#00000000', 'fill-pattern': 'solid' }, { theme: { roles: { subTopic: { properties: { 'svg:fill': '#00000000' }, extra: {} }, map: { properties: { 'svg:fill': '#6EE2FD' }, extra: {} } }, extra: {} } as unknown as Theme });
    expect(s.el.querySelector('.mw-shape')!.getAttribute('fill')).toBe('none');
  });

  it('an underline topic with a "crossing" fill pattern is drawn as a filled block', () => {
    const t = sub('Main');
    const { el } = renderOne(t, 'main', { 'shape-class': 'org.xmind.topicShape.underline', 'svg:fill': '#FFC947', 'fill-pattern': 'crossing' });
    expect(el.querySelector('.mw-shape-fill')).not.toBeNull();
    const plain = renderOne(sub('Main'), 'main', { 'shape-class': 'org.xmind.topicShape.underline', 'svg:fill': '#FFC947', 'fill-pattern': 'solid' });
    expect(plain.el.querySelector('.mw-shape-fill')).toBeNull();
  });

  it('keeps the empty last line of a title that ends with a line break', () => {
    const plain = content('Englisch', 'sub');
    const broken = content('\nEnglisch\n', 'sub');
    expect(broken.lines).toHaveLength(3);
    expect(broken.height).toBeGreaterThan(plain.height);
  });
  it('gives a title of spaces the width of its spaces', () => {
    expect(content('                      ', 'sub').width).toBeGreaterThan(content(' ', 'sub').width + 20);
  });

  it('knows the quote, book quote and stack shapes', () => {
    expect(shapeKind('org.xmind.topicShape.doubleQuote')).toBe('doubleQuote');
    expect(shapeKind('org.xmind.topicShape.singleBookQuote')).toBe('singleBookQuote');
    expect(shapeKind('org.xmind.topicShape.stack')).toBe('stack');
    expect(shapeKind('org.xmind.topicShape.squareBracket')).toBe('squareBracket');
    for (const k of ['singleQuote', 'doubleQuote', 'singleBookQuote', 'doubleBookQuote', 'squareBracket', 'stack'] as const) {
      expect(shapePath(k, 120, 40)).toMatch(/^M/);
    }
    // the shape needs room beside the text
    const plain = content('Text', 'sub');
    const quoted = content('Text', 'sub', fakeWidth, {}, { 'shape-class': 'org.xmind.topicShape.doubleQuote' });
    expect(quoted.width).toBeGreaterThan(plain.width);
  });

  it('the bight branch form is a tapering curve', () => {
    const root = sub('r');
    const a = sub('a');
    root.children.attached = [a];
    const sheet = makeSheet(root, { theme: { roles: { centralTopic: { properties: { 'line-class': 'org.xmind.branchConnection.bight' }, extra: {} } }, extra: {} } as unknown as Theme });
    const layout = emptyLayout();
    place(layout.topics, root, 'central', 0, 0, 0, 100, 40);
    place(layout.topics, a, 'main', 1, 200, 0, 100, 40, root.id);
    layout.connectors.push({ fromId: root.id, toId: a.id, points: [{ x: 100, y: 20 }, { x: 200, y: 20 }], shape: 'rounded-elbow' });
    const r = createSheetRenderer(document, { measureText: fakeWidth });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    r.render(svg, emptyWorkbook(sheet), sheet, layout, { resolveResource: () => undefined, readOnly: true, dark: false });
    expect(svg.querySelector('.mw-connector.mw-tapered')).not.toBeNull();
  });
});
