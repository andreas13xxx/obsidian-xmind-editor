import type { LayoutResult, PlacedTopic, TopicRole } from '../../src/layout/types';
import { createTopic, type Sheet, type Topic, type Workbook } from '../../src/model/types';

export const fakeWidth = (text: string, font: string): number => {
  const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 14);
  return text.length * size * 0.5;
};

export function emptyWorkbook(sheet: Sheet): Workbook {
  return { sheets: [sheet], metadata: {}, attachments: new Map(), sourceFormat: 'xmind-json' };
}

export function makeSheet(root: Topic, extra: Partial<Sheet> = {}): Sheet {
  return { id: 's1', title: 'Sheet 1', rootTopic: root, relationships: [], zones: [], extra: {}, ...extra };
}

export function place(map: Map<string, PlacedTopic>, topic: Topic, role: TopicRole, depth: number, x: number, y: number, w = 120, h = 36, parentId?: string, side: PlacedTopic['side'] = 'right'): void {
  map.set(topic.id, { topic, role, depth, rect: { x, y, width: w, height: h }, side, parentId });
}

export function emptyLayout(): LayoutResult {
  return { topics: new Map(), connectors: [], boundaries: [], summaries: [], grids: [], bounds: { x: -100, y: -100, width: 600, height: 400 } };
}

export { createTopic };
