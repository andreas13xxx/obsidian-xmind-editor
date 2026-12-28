import { newId, pruneNested, walk, getTopic } from '../model/index';
import type { Sheet, Topic } from '../model/index';
import { outlineToTopics, parseOutline, toPlainOutline } from './outline';

/** Internal clipboard type; the host sets it next to "text/plain". */
export const CLIPBOARD_MIME = 'application/x-map-weaver-topics';
const FORMAT = 'map-weaver/topics';

export interface ClipboardPayload {
  /** Value for `CLIPBOARD_MIME`. */
  json: string;
  /** Value for "text/plain": tab-indented outline. */
  text: string;
}

export interface ClipboardInput {
  json?: string;
  text?: string;
}

/** Copies the given topics (nested ones are covered by their ancestors). */
export function buildClipboard(sheet: Sheet, ids: readonly string[]): ClipboardPayload {
  const top = pruneNested(sheet, ids);
  if (top.length === 0) throw new Error('Nothing selected to copy');
  const topics = top.map((id) => structuredClone(getTopic(sheet, id)));
  return { json: JSON.stringify({ format: FORMAT, version: 1, topics }), text: toPlainOutline(topics) };
}

/** Fresh ids everywhere; references among the pasted topics are remapped; floating positions dropped. */
export function refreshIds(topics: Topic[]): Topic[] {
  const map = new Map<string, string>();
  for (const t of topics) {
    walk(t, (x) => {
      const old = x.id;
      x.id = newId();
      map.set(old, x.id);
      for (const b of x.boundaries) b.id = newId();
    });
  }
  for (const t of topics) {
    walk(t, (x) => {
      delete x.position;
      for (const s of x.summaries) {
        s.id = newId();
        s.topicId = map.get(s.topicId) ?? s.topicId;
      }
      if (x.href?.startsWith('xmind:#')) {
        const n = map.get(x.href.slice(7));
        if (n) x.href = `xmind:#${n}`;
      }
    });
  }
  return topics;
}

/** Topics to insert for pasted data. Returns [] when there is nothing usable. Throws on a broken internal payload. */
export function topicsFromClipboard(input: ClipboardInput): Topic[] {
  if (input.json) {
    let data: { format?: string; topics?: Topic[] };
    try {
      data = JSON.parse(input.json) as typeof data;
    } catch (e) {
      throw new Error(`Clipboard data of Map Weaver is damaged: ${(e as Error).message}`, { cause: e });
    }
    if (data.format === FORMAT && Array.isArray(data.topics)) return refreshIds(data.topics);
  }
  const text = input.text ?? '';
  const nodes = parseOutline(text);
  if (nodes.length === 0) return [];
  // A single top-level line with sub-items: that line is the pasted topic. Several lines: each one is a topic.
  return outlineToTopics(nodes);
}
