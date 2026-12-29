// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import { createSheetRenderer, exportSvg } from '../../src/render';
import type { LayoutResult } from '../../src/layout/types';
import { createTopic } from '../../src/model/types';
import { emptyLayout, emptyWorkbook, fakeWidth, makeSheet, place } from './helpers';

// jsdom's Blob cannot be read by Vitest 5 (a Vitest bug), so the renderer takes its data: URL path, which is what exports use too.
beforeAll(() => {
  (URL as unknown as { createObjectURL?: unknown }).createObjectURL = undefined;
});

// 1x1 transparent PNG
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='), (c) => c.charCodeAt(0));

function build() {
  const child = createTopic('Child with a long title that should wrap onto several lines for sure', {
    markers: [{ markerId: 'priority-1', extra: {} }, { markerId: 'smiley-smile', extra: {} }, { markerId: 'flag-red', extra: {} }, { markerId: 'totally-unknown', extra: {} }, { markerId: 'task-half', extra: {} }],
    labels: ['alpha', 'beta'],
    notes: { plain: 'a note', extra: {} },
    href: 'https://example.com',
    customWidth: 160,
  });
  const rich = createTopic('Bold red', { titleSpans: [{ text: 'Bold ', style: { 'fo:font-weight': 'bold' } }, { text: 'red', style: { 'fo:color': '#ff0000' } }], task: { progress: 0.5, extra: {} } });
  const withImg = createTopic('Pic', { image: { src: 'xap:resources/a.png', extra: {} } });
  const folded = createTopic('Folded', { folded: true });
  folded.children.attached.push(createTopic('hidden'));
  const floating = createTopic('Floating');
  const callout = createTopic('Callout');
  const summaryTopic = createTopic('Sum');
  const root = createTopic('Root', { numbering: { format: 'org.xmind.numbering.arabic', extra: {} } });
  root.children.attached.push(child, rich, withImg, folded);
  root.children.detached.push(floating);
  root.children.callout.push(callout);
  root.children.summary.push(summaryTopic);
  root.boundaries.push({ id: 'b1', title: 'Group', range: { start: 0, end: 1 }, extra: {} });
  root.summaries.push({ id: 'sm1', range: { start: 0, end: 1 }, topicId: summaryTopic.id, extra: {} });
  const sheet = makeSheet(root, {
    relationships: [{ id: 'r1', end1Id: child.id, end2Id: rich.id, title: 'relates', extra: {}, style: { properties: { 'line-pattern': 'dash', 'arrow-end-class': 'org.xmind.arrowShape.triangle' }, extra: {} } }],
  });
  const wb = emptyWorkbook(sheet);
  wb.attachments.set('resources/a.png', PNG);
  const layout: LayoutResult = emptyLayout();
  place(layout.topics, root, 'central', 0, 0, 0, 100, 40);
  place(layout.topics, child, 'main', 1, 200, -80, 180, 90, root.id);
  place(layout.topics, rich, 'main', 1, 200, 20, 120, 36, root.id);
  place(layout.topics, withImg, 'main', 1, 200, 80, 120, 90, root.id);
  place(layout.topics, folded, 'sub', 1, 200, 200, 80, 30, root.id);
  place(layout.topics, floating, 'floating', 1, -300, 100, 80, 30);
  place(layout.topics, callout, 'callout', 1, 350, 50, 80, 30, rich.id);
  place(layout.topics, summaryTopic, 'summary', 1, 420, -40, 80, 30, root.id);
  layout.connectors.push({ fromId: root.id, toId: child.id, shape: 'curve', points: [{ x: 100, y: 20 }, { x: 200, y: -35 }] }, { fromId: root.id, toId: rich.id, shape: 'rounded-elbow', points: [{ x: 100, y: 20 }, { x: 200, y: 38 }] });
  layout.boundaries.push({ id: 'b1', ownerId: root.id, rect: { x: 190, y: -90, width: 200, height: 150 } });
  layout.summaries.push({ id: 'sm1', ownerId: root.id, topicId: summaryTopic.id, bracket: [{ x: 400, y: -80 }, { x: 410, y: -80 }, { x: 410, y: 60 }, { x: 400, y: 60 }] });
  return { wb, sheet, layout, ids: { root, child, rich, withImg, folded, floating, callout, summaryTopic } };
}

describe('SheetRenderer', () => {
  it('renders every element kind with data attributes', () => {
    const { wb, sheet, layout, ids } = build();
    const r = createSheetRenderer(document, { measureText: fakeWidth });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    r.render(svg, wb, sheet, layout, { resolveResource: (p) => wb.attachments.get(p), readOnly: false, dark: false });
    for (const t of Object.values(ids)) expect(svg.querySelector(`[data-topic-id="${t.id}"]`), t.title).not.toBeNull();
    expect(svg.querySelector('[data-rel-id="r1"] .mw-rel-title')?.textContent).toBe('relates');
    expect(svg.querySelector('[data-rel-id="r1"] .mw-arrow')).not.toBeNull();
    expect(svg.querySelector('[data-rel-id="r1"] .mw-rel-line')?.getAttribute('stroke-dasharray')).toBeTruthy();
    expect(svg.querySelector('[data-boundary-id="b1"] .mw-boundary-title')?.textContent).toBe('Group');
    expect(svg.querySelector('[data-summary-id="sm1"]')).not.toBeNull();
    expect(svg.querySelectorAll('.mw-connector')).toHaveLength(2);
    // markers: known + unknown (badge with title) + task progress icon
    const markers = [...svg.querySelectorAll(`[data-topic-id="${ids.child.id}"] .mw-marker`)];
    expect(markers).toHaveLength(5);
    expect(svg.querySelector('[data-marker-id="totally-unknown"] title')?.textContent).toBe('totally-unknown');
    expect(svg.querySelectorAll(`[data-topic-id="${ids.rich.id}"] .mw-marker`)).toHaveLength(1); // planned task: its priority badge (XMind 27)
    expect(svg.querySelectorAll(`[data-topic-id="${ids.child.id}"] .mw-label`)).toHaveLength(2);
    expect(svg.querySelector(`[data-topic-id="${ids.child.id}"] [data-indicator="note"]`)).not.toBeNull();
    expect(svg.querySelector(`[data-topic-id="${ids.child.id}"] [data-indicator="link"]`)).not.toBeNull();
    expect(svg.querySelector(`[data-topic-id="${ids.withImg.id}"] image`)?.getAttribute('href')).toMatch(/^(data|blob):/);
    expect(svg.querySelector(`[data-topic-id="${ids.folded.id}"] .mw-fold`)?.textContent).toContain('1');
    // numbering prefix on first child, rich spans produce several tspans
    expect(svg.querySelector(`[data-topic-id="${ids.child.id}"] .mw-numbering`)?.textContent).toBe('1.');
    expect(svg.querySelectorAll(`[data-topic-id="${ids.rich.id}"] tspan`).length).toBeGreaterThanOrEqual(2);
    // long title wraps
    expect(svg.querySelectorAll(`[data-topic-id="${ids.child.id}"] .mw-text`).length).toBeGreaterThan(1);
    r.dispose();
  });

  it('setSelection toggles mw-selected; readOnly sets the class used to hide hover', () => {
    const { wb, sheet, layout, ids } = build();
    const r = createSheetRenderer(document, { measureText: fakeWidth });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    r.render(svg, wb, sheet, layout, { resolveResource: () => undefined, readOnly: true, dark: true });
    expect(svg.classList.contains('mw-readonly')).toBe(true);
    r.setSelection(svg, [ids.child.id]);
    expect(svg.querySelectorAll('.mw-selected')).toHaveLength(1);
    r.setSelection(svg, []);
    expect(svg.querySelectorAll('.mw-selected')).toHaveLength(0);
    // missing image shows a placeholder, not nothing
    expect(svg.querySelector('.mw-image-missing')).not.toBeNull();
  });

  it('measure matches the box content and grows with text and wrapping', () => {
    const { wb, sheet, ids } = build();
    const r = createSheetRenderer(document, { measureText: fakeWidth });
    r.prepare(wb, sheet, { resolveResource: (p) => wb.attachments.get(p), dark: false });
    const small = r.measure(createTopic('a'), 'sub');
    const longer = r.measure(createTopic('a much longer title'), 'sub');
    expect(longer.width).toBeGreaterThan(small.width);
    const wrapped = r.measure(createTopic('word '.repeat(80)), 'sub');
    expect(wrapped.height).toBeGreaterThan(small.height * 3);
    expect(wrapped.width).toBeLessThan(440);
    expect(r.measure(ids.withImg, 'main').height).toBeGreaterThan(40);
  });
});

describe('exportSvg', () => {
  it('is standalone: xmlns, inlined styles, data-url images, no CSS variables', () => {
    const { wb, sheet, layout } = build();
    const out = exportSvg(wb, sheet, layout, { measureText: fakeWidth, doc: document, resolveResource: (p) => wb.attachments.get(p) });
    expect(out.startsWith('<svg')).toBe(true);
    expect(out).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(out).toContain('viewBox=');
    expect(out).toContain('data:image/png;base64,');
    expect(out).not.toContain('var(');
    expect(out).not.toContain('mw-hit');
    expect(out).toContain('data-topic-id');
    const doc = new DOMParser().parseFromString(out, 'image/svg+xml');
    expect(doc.querySelector('parsererror')).toBeNull();
  });
});

describe('task data of XMind 8 files', () => {
  it('turns start date, duration and person into chips', async () => {
    const { taskInfoChips } = await import('../../src/render/content');
    const t = createTopic('Aufgabe', { id: 'x' });
    t.extra['extensions'] = [{ provider: 'org.xmind.ui.taskInfo', content: [{ name: 'assigned-to', content: 'Daniel' }, { name: 'start-date', content: '2015-04-16' }, { name: 'duration', content: '2d' }] }];
    const chips = taskInfoChips(t);
    expect(chips).toHaveLength(3);
    expect(chips.slice(1)).toEqual(['2d', 'Daniel']);
    expect(taskInfoChips(createTopic('leer', { id: 'y' }))).toEqual([]);
  });
});

describe('XMind 27 object shapes', () => {
  it('parses every line pattern XMind names', async () => {
    const { parseLinePattern } = await import('../../src/render/style');
    expect(['solid', 'dash', 'dot', 'dash-dot', 'dash-dot-dot', 'handdrawn-dash', undefined].map(parseLinePattern)).toEqual(['solid', 'dashed', 'dotted', 'dash-dot', 'dash-dot-dot', 'dashed', 'solid']);
  });

  it('draws no head for arrow names XMind does not draw', async () => {
    const { arrowHead } = await import('../../src/render/shapes');
    const tip = { x: 0, y: 0 };
    for (const k of ['triangle', 'antiTriangle', 'spearhead', 'dot', 'square', 'diamond', 'attached', 'herringbone', 'hook', 'doublearrow']) expect(arrowHead(`org.xmind.arrowShape.${k}`, tip, 0, 10), k).toBeDefined();
    for (const k of ['none', 'normal', 'ring', 'squarering', 'eye']) expect(arrowHead(`org.xmind.arrowShape.${k}`, tip, 0, 10), k).toBeUndefined();
  });

  it('gives each summary shape its own bracket', async () => {
    const { summaryPath } = await import('../../src/render');
    const b = [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 100 }, { x: 0, y: 100 }];
    const paths = ['round', 'square', 'angle', 'curly', 'straight'].map((k) => summaryPath(b, `org.xmind.summaryShape.${k}`));
    expect(new Set(paths).size).toBe(5);
    expect(summaryPath(b, 'org.xmind.summaryShape.fold')).toBe(paths[0]);
  });
});

describe('curve connector', () => {
  it('is an arc with its corner at (parent.x, child.y), not an S-curve', async () => {
    const { connectorGeometry } = await import('../../src/render/shapes');
    const g = connectorGeometry([{ x: 0, y: 0 }, { x: 90, y: 60 }], 'curve');
    const seg = g.segments?.[0];
    expect(seg?.[1]).toEqual({ x: 0, y: 40 });
    expect(seg?.[2]).toEqual({ x: 30, y: 60 });
  });
});
