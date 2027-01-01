// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { readWorkbook } from '../../src/format';
import { DEFAULT_LAYOUT_OPTIONS, layoutSheetWithWarnings } from '../../src/layout';
import type { Sheet } from '../../src/model/types';
import { createSheetRenderer, exportSvg } from '../../src/render';
import { fakeWidth } from './helpers';

function draw(file: string, sheetIndex: number, edit?: (sheet: Sheet) => void) {
  const wb = readWorkbook(new Uint8Array(readFileSync(`test/suite/${file}.xmind`)));
  const sheet = wb.sheets[sheetIndex]!;
  edit?.(sheet);
  const r = createSheetRenderer(document, { measureText: fakeWidth });
  r.prepare(wb, sheet, { resolveResource: (p) => wb.attachments.get(p), dark: false });
  const { result } = layoutSheetWithWarnings(sheet, { ...DEFAULT_LAYOUT_OPTIONS, measure: r.measure });
  return { sheet, result, svg: new DOMParser().parseFromString(exportSvg(wb, sheet, result, { doc: document }), 'image/svg+xml') };
}

it('draws every zone of zones.xmind as a frame with a title bar, in file order', () => {
  const { sheet, svg } = draw('zones', 0);
  const zones = [...svg.querySelectorAll('.mw-zone')];
  expect(zones.map((z) => z.getAttribute('data-zone-id'))).toEqual(sheet.zones.map((z) => z.id));
  expect(zones.map((z) => z.querySelector('.mw-zone-text')?.textContent)).toEqual(['Vorher', 'Vor Ort', 'Danach']);
  expect(zones[0]!.querySelector('.mw-zone-frame')).not.toBeNull();
});

it('puts a zone under the topics, and keeps it inside the bounds of the sheet', () => {
  const { result, svg } = draw('zones', 0);
  const layers = [...svg.querySelectorAll('.mw-layer')].map((l) => l.getAttribute('class'));
  expect(layers.indexOf('mw-layer mw-zones')).toBeLessThan(layers.indexOf('mw-layer mw-topics'));
  for (const z of result.zones!) {
    expect(z.rect.x).toBeGreaterThanOrEqual(result.bounds.x);
    expect(z.rect.y).toBeGreaterThan(result.bounds.y);
    expect(z.rect.x + z.rect.width).toBeLessThanOrEqual(result.bounds.x + result.bounds.width);
  }
});

it('draws a zone without a title, an empty one, and nested ones', () => {
  expect(draw('zones', 2).svg.querySelectorAll('.mw-zone')).toHaveLength(8);
  expect(draw('zones', 1).svg.querySelectorAll('.mw-zone')).toHaveLength(3);
});

it('skips a zone without a size', () => {
  const wb = readWorkbook(new Uint8Array(readFileSync('test/suite/zones.xmind')));
  const sheet = wb.sheets[0]!;
  delete sheet.zones[0]!.extra.size;
  const r = createSheetRenderer(document, { measureText: fakeWidth });
  r.prepare(wb, sheet, { resolveResource: () => undefined, dark: false });
  const { result } = layoutSheetWithWarnings(sheet, { ...DEFAULT_LAYOUT_OPTIONS, measure: r.measure });
  expect(result.zones).toHaveLength(2);
});

it('draws a microphone after the topic of an audio note (extras.xmind)', () => {
  const { svg } = draw('extras', 2);
  const marks = [...svg.querySelectorAll('[data-indicator="audio"]')];
  expect(marks).toHaveLength(2);
});

it('draws a folded zone as its title bar only, and hides the topics inside it', () => {
  const { sheet, result, svg } = draw('zones', 2);
  const folded = sheet.zones.find((z) => z.extra.folded === true)!;
  const g = svg.querySelector(`.mw-zone[data-zone-id="${folded.id}"]`)!;
  expect(g.classList.contains('mw-zone-folded')).toBe(true);
  expect(g.querySelector('.mw-zone-frame')).toBeNull();
  for (const id of (folded.extra.items as string[])) {
    expect(result.topics.has(id)).toBe(false);
    expect(svg.querySelector(`[data-topic-id="${id}"]`)).toBeNull();
  }
  // the other zones keep their topics
  expect(svg.querySelectorAll('.mw-zone-folded')).toHaveLength(1);
});

it('gives every open zone a fold button and a grip for the size', () => {
  const { svg } = draw('zones', 0);
  expect(svg.querySelectorAll('[data-zone-fold]')).toHaveLength(3);
  expect(svg.querySelectorAll('[data-zone-grip]')).toHaveLength(3);
});

it('tells the hit on a zone from the hit on its fold button and its grip', async () => {
  const { hitFromTarget } = await import('../../src/obsidian/canvas-input');
  const { sheet, svg } = draw('zones', 0);
  const id = sheet.zones[0]!.id;
  const at = (sel: string) => svg.querySelector(`.mw-zone[data-zone-id="${id}"] ${sel}`);
  expect(hitFromTarget(at('.mw-zone-title'))).toEqual({ kind: 'zone', id });
  expect(hitFromTarget(at('.mw-zone-frame'))).toEqual({ kind: 'zone', id });
  expect(hitFromTarget(at('.mw-zone-fold circle'))).toEqual({ kind: 'zone-fold', id });
  expect(hitFromTarget(at('.mw-zone-grip path'))).toEqual({ kind: 'zone-grip', id });
});

it('draws a zone that fits its content round its topics, whatever size the file says', () => {
  const small = (s: Sheet) => {
    for (const z of s.zones) if (z.extra.autoFitContent === true) z.extra.size = { width: 100, height: 60 };
  };
  const { sheet, result } = draw('zones', 3, small);
  const fit = sheet.zones.find((z) => z.extra.autoFitContent === true)!;
  const z = result.zones!.find((x) => x.id === fit.id)!;
  for (const id of fit.extra.items as string[]) {
    const r = result.topics.get(id)!.rect;
    expect(r.x).toBeGreaterThanOrEqual(z.rect.x);
    expect(r.y).toBeGreaterThanOrEqual(z.rect.y);
    expect(r.x + r.width).toBeLessThanOrEqual(z.rect.x + z.rect.width);
    expect(r.y + r.height).toBeLessThanOrEqual(z.rect.y + z.rect.height);
  }
  expect(z.rect.width).toBeGreaterThan(300);
});

it('lists the central topic and the zones, outer zones first, in the layer order XMind 27 draws by', () => {
  for (let i = 0; i < 4; i++) {
    const { sheet } = draw('zones', i);
    const order = sheet.extra.arrangeableLayerOrder as string[];
    expect(order[0]).toBe(sheet.rootTopic.id);
    expect(order.slice(1, 1 + sheet.zones.length)).toEqual(sheet.zones.map((z) => z.id));
  }
});

it('puts no zone into the items of a zone: XMind 27 has a zone in a zone only by where the frames lie', () => {
  for (let i = 0; i < 4; i++) {
    const { sheet } = draw('zones', i);
    const zoneIds = new Set(sheet.zones.map((z) => z.id));
    for (const z of sheet.zones) for (const item of (z.extra.items as string[] | undefined) ?? []) expect(zoneIds.has(item)).toBe(false);
  }
});
