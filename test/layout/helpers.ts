import { createTopic, type Sheet, type Topic } from '../../src/model/types';
import type { LayoutOptions, LayoutResult, PlacedTopic, Rect } from '../../src/layout';
import { DEFAULT_LAYOUT_OPTIONS } from '../../src/layout';

export function T(title: string, kids: Topic[] = [], partial: Partial<Topic> = {}): Topic {
  const t = createTopic(title, { id: title, ...partial });
  t.children.attached = kids;
  return t;
}

export function sheetOf(root: Topic): Sheet {
  return { id: 's', title: 's', rootTopic: root, relationships: [], zones: [], extra: {} };
}

export const options: LayoutOptions = {
  ...DEFAULT_LAYOUT_OPTIONS,
  measure: (t) => ({ width: 20 + 8 * t.title.length, height: 30 }),
};

export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

export function overlappingPairs(r: LayoutResult): string[] {
  const list = [...r.topics.values()];
  const out: string[] = [];
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i] as PlacedTopic, b = list[j] as PlacedTopic;
      if (overlaps(a.rect, b.rect)) out.push(`${a.topic.id}|${b.topic.id}`);
    }
  return out;
}

export const cx = (p: PlacedTopic): number => p.rect.x + p.rect.width / 2;
export const cy = (p: PlacedTopic): number => p.rect.y + p.rect.height / 2;
