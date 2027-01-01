// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { readWorkbook } from '../../src/format';
import { DEFAULT_LAYOUT_OPTIONS, layoutSheetWithWarnings } from '../../src/layout';
import type { Topic } from '../../src/model/types';
import { createSheetRenderer, exportSvg } from '../../src/render';
import { fakeWidth } from './helpers';

const find = (t: Topic, title: string): Topic | undefined => (t.title === title ? t : t.children.attached.map((c) => find(c, title)).find(Boolean));

it('draws the P2 badge after a task marker too (tasks.xmind "Haupt 2 mit Marker")', () => {
  const wb = readWorkbook(new Uint8Array(readFileSync('test/suite/tasks.xmind')));
  const sheet = wb.sheets.find((s) => find(s.rootTopic, 'Haupt 2 mit Marker'))!;
  const topic = find(sheet.rootTopic, 'Haupt 2 mit Marker')!;
  expect(topic.markers.some((m) => m.markerId.startsWith('task-'))).toBe(true);
  const r = createSheetRenderer(document, { measureText: fakeWidth });
  r.prepare(wb, sheet, { resolveResource: (p) => wb.attachments.get(p), dark: false });
  const { result } = layoutSheetWithWarnings(sheet, { ...DEFAULT_LAYOUT_OPTIONS, measure: r.measure });
  const svg = new DOMParser().parseFromString(exportSvg(wb, sheet, result, { doc: document }), 'image/svg+xml');
  const group = svg.querySelector(`[data-topic-id="${topic.id}"]`)!;
  expect(group.querySelector('.mw-task-priority')?.getAttribute('data-priority')).toBe('2');
});
