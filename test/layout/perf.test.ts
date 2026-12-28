import { describe, expect, it } from 'vitest';
import { layoutSheet, SUPPORTED_STRUCTURES } from '../../src/layout';
import type { Topic } from '../../src/model/types';
import { options, sheetOf, T } from './helpers';

function big(n: number, structure: string): Topic {
  let id = 0;
  const root = T('root', [], { structureClass: structure });
  const queue: Topic[] = [root];
  while (id < n - 1) {
    const parent = queue.shift()!;
    for (let k = 0; k < 4 && id < n - 1; k++) {
      const c = T(`n${id++}`);
      parent.children.attached.push(c);
      queue.push(c);
    }
  }
  return root;
}

describe('performance', () => {
  for (const s of SUPPORTED_STRUCTURES) {
    it(`${s.id}: 2000 topics well under budget`, () => {
      const sheet = sheetOf(big(2000, s.id));
      layoutSheet(sheet, options); // warm up
      const t0 = performance.now();
      const r = layoutSheet(sheet, options);
      const ms = performance.now() - t0;
      expect(r.topics.size).toBe(2000);
      expect(ms).toBeLessThan(200);
    });
  }
});
