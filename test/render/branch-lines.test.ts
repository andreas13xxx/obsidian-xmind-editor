// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { DEFAULT_LAYOUT_OPTIONS, layoutSheet } from '../../src/layout';
import { createSheetRenderer } from '../../src/render';
import { withoutSubtreeLine } from '../../src/render/style';
import { createTopic } from '../../src/model/types';
import type { Topic } from '../../src/model/types';
import { emptyLayout, emptyWorkbook, fakeWidth, makeSheet, place } from './helpers';

const styled = (title: string, props: Record<string, string>): Topic => createTopic(title, { style: { properties: props, extra: {} } });

function draw(root: Topic, layout: ReturnType<typeof emptyLayout>, sheetExtra = {}): SVGSVGElement {
  const sheet = makeSheet(root, sheetExtra);
  const r = createSheetRenderer(document, { measureText: fakeWidth });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  r.render(svg, emptyWorkbook(sheet), sheet, layout, { resolveResource: () => undefined, readOnly: true, dark: false });
  return svg;
}

const line = (svg: SVGSVGElement, toId: string): Element => svg.querySelector(`[data-to-id="${toId}"] , path[data-to-id="${toId}"]`) as Element;

describe('line properties of a topic belong to the lines below it (XMind 27, "Zweiglinien Breite und Muster")', () => {
  const build = (props: Record<string, string>) => {
    const root = createTopic('r');
    const a = styled('a', props);
    const b = createTopic('b');
    const c = createTopic('c');
    root.children.attached = [a];
    a.children.attached = [b];
    b.children.attached = [c];
    const layout = emptyLayout();
    place(layout.topics, root, 'central', 0, 0, 0, 100, 40);
    place(layout.topics, a, 'main', 1, 200, 0, 100, 40, root.id);
    place(layout.topics, b, 'sub', 2, 400, 0, 100, 40, a.id);
    place(layout.topics, c, 'sub', 3, 600, 0, 100, 40, b.id);
    layout.connectors.push(
      { fromId: root.id, toId: a.id, points: [{ x: 100, y: 20 }, { x: 200, y: 20 }], shape: 'rounded-elbow' },
      { fromId: a.id, toId: b.id, points: [{ x: 300, y: 20 }, { x: 400, y: 20 }], shape: 'rounded-elbow' },
      { fromId: b.id, toId: c.id, points: [{ x: 500, y: 20 }, { x: 600, y: 20 }], shape: 'rounded-elbow' },
    );
    return { svg: draw(root, layout), a, b, c };
  };

  it('a dashed topic keeps the line from its parent solid and dashes the lines below it, all the way down', () => {
    const { svg, a, b, c } = build({ 'line-pattern': 'dash' });
    expect(line(svg, a.id).getAttribute('stroke-dasharray')).toBeNull();
    expect(line(svg, b.id).getAttribute('stroke-dasharray')).not.toBeNull();
    expect(line(svg, c.id).getAttribute('stroke-dasharray')).not.toBeNull();
  });

  it('a 5pt topic keeps the line from its parent thin, frames itself in 5pt and thickens the lines below it', () => {
    const { svg, a, b, c } = build({ 'line-width': '5pt' });
    const w = (e: Element): number => Number(e.getAttribute('stroke-width'));
    expect(w(line(svg, a.id))).toBeLessThan(w(line(svg, b.id)));
    expect(w(line(svg, b.id))).toBe(5);
    expect(w(line(svg, c.id))).toBe(w(line(svg, b.id)));
    const frame = svg.querySelector(`[data-topic-id="${a.id}"] .mw-shape`) ?? svg.querySelector(`[data-topic-id="${a.id}"] path, [data-topic-id="${a.id}"] rect`);
    expect(Number(frame?.getAttribute('stroke-width'))).toBe(5);
  });

  it('the colour of a topic still colours the line leading to it', () => {
    const { svg, a } = build({ 'line-color': '#e53935' });
    expect(line(svg, a.id).getAttribute('stroke')).toBe('#e53935');
  });
});

describe('forms of the lines below a main topic (XMind 27, "Zweiglinien Formen")', () => {
  const form = (cls: string): { d: string } => {
    const root = createTopic('r');
    const a = styled('a', { 'line-class': `org.xmind.branchConnection.${cls}` });
    const b = createTopic('b');
    a.children.attached = [b];
    root.children.attached = [a];
    const layout = emptyLayout();
    place(layout.topics, root, 'central', 0, 0, 0, 100, 40);
    place(layout.topics, a, 'main', 1, 200, 100, 100, 40, root.id);
    place(layout.topics, b, 'sub', 2, 400, 40, 100, 30, a.id);
    layout.connectors.push({ fromId: a.id, toId: b.id, points: [{ x: 300, y: 120 }, { x: 400, y: 55 }], shape: 'curve' });
    const svg = draw(root, layout);
    return { d: line(svg, b.id).getAttribute('d') ?? '' };
  };

  it('a curve runs straight out of the parent for a few pixels before it bends', () => {
    expect(form('curve').d).toMatch(/^M300 120L312 120C/);
  });

  it('bight and roundedfold are S-curves from the middle of the parent side, level at both ends', () => {
    for (const cls of ['bight', 'roundedfold']) {
      const m = /^M300 120C350 120 350 (\S+) 400 (\S+)$/.exec(form(cls).d);
      expect(m, cls).not.toBeNull();
    }
  });
});

describe('underlined chains', () => {
  it('a topic with one underlined child sits level with it: the underline is on the parent middle', () => {
    const root = createTopic('r');
    const a = createTopic('a');
    const b = createTopic('b');
    root.children.attached = [a];
    a.children.attached = [b];
    const sheet = makeSheet(root, { theme: { roles: { subTopic: { properties: { 'shape-class': 'org.xmind.topicShape.underline' }, extra: {} } }, extra: {} } as never });
    const result = layoutSheet(sheet, { ...DEFAULT_LAYOUT_OPTIONS, measure: (t, role) => ({ width: 80, height: role === 'sub' ? 24 : 36, ...(role === 'sub' && { underline: true }) }) });
    const pa = result.topics.get(a.id)!.rect;
    const pb = result.topics.get(b.id)!.rect;
    expect(pb.y + pb.height).toBeCloseTo(pa.y + pa.height / 2, 0);
  });

  it('an underlined parent sends its lines from its underline, so its only child is level with the underline', () => {
    const root = createTopic('r');
    const a = createTopic('a');
    const b = createTopic('b');
    const c = createTopic('c');
    root.children.attached = [a];
    a.children.attached = [b];
    b.children.attached = [c];
    const sheet = makeSheet(root);
    const result = layoutSheet(sheet, { ...DEFAULT_LAYOUT_OPTIONS, measure: (t, role) => ({ width: 80, height: role === 'sub' ? 24 : 36, ...(role === 'sub' && { underline: true }) }) });
    const pb = result.topics.get(b.id)!.rect;
    const pc = result.topics.get(c.id)!.rect;
    expect(pc.y + pc.height).toBeCloseTo(pb.y + pb.height, 0);
  });
});

describe('trees', () => {
  it('the trunk of a branch turns into the underline of its sub-topic through a round corner', () => {
    const root = createTopic('r', { structureClass: 'org.xmind.ui.tree.branch-aligned.right.btt' });
    const a = createTopic('Haupt');
    const b = createTopic('Unter');
    root.children.attached = [a];
    a.children.attached = [b];
    const sheet = makeSheet(root);
    const wb = emptyWorkbook(sheet);
    const r = createSheetRenderer(document, { measureText: fakeWidth });
    r.prepare(wb, sheet, { resolveResource: () => undefined, dark: false });
    const result = layoutSheet(sheet, { ...DEFAULT_LAYOUT_OPTIONS, measure: r.measure });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    r.render(svg, wb, sheet, result, { resolveResource: () => undefined, readOnly: true, dark: false });
    const d = line(svg, b.id).getAttribute('d') ?? '';
    expect(d).toMatch(/Q/);
  });
});

describe('withoutSubtreeLine', () => {
  it('drops concrete line values but keeps "inherited" markers', () => {
    const t = styled('t', { 'line-width': '5pt', 'line-pattern': 'inherited', 'line-color': '#f00' });
    const p = withoutSubtreeLine(t).style?.properties ?? {};
    expect(p['line-width']).toBeUndefined();
    expect(p['line-pattern']).toBe('inherited');
    expect(p['line-color']).toBe('#f00');
  });
});
