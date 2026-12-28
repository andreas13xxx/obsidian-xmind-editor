import { walk } from '../model/index';
import type { Sheet } from '../model/index';

/** Calls `fn(id, title)` for every topic of the sheet in document order. */
export function walkTopics(sheet: Sheet, fn: (id: string, title: string) => void): void {
  walk(sheet.rootTopic, (t) => {
    fn(t.id, t.title);
  });
}
