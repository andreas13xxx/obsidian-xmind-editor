import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readWorkbook } from '../../src/format';
import { layoutSheetWithWarnings } from '../../src/layout';
import { cx, cy, options } from './helpers';
import { describeFixtures } from '../helpers/fixtures';

const fish = (): ReturnType<typeof readWorkbook> => readWorkbook(new Uint8Array(readFileSync('test/fixtures/Fisch.xmind')));

describeFixtures(['Fisch'], 'fishbone (Fisch.xmind, Map 2)', () => {
  const wb = fish();
  const sheet = wb.sheets[1]!;
  const { result, warnings } = layoutSheetWithWarnings(sheet, options);
  const head = result.topics.get(sheet.rootTopic.id)!;
  const kids = sheet.rootTopic.children.attached.map((k) => result.topics.get(k.id)!);

  it('knows the structure', () => expect(warnings).toEqual([]));

  it('puts the bones left of the head, first above, then below, in turn', () => {
    kids.forEach((k, i) => {
      expect(cx(k)).toBeLessThan(head.rect.x);
      if (i % 2 === 0) expect(cy(k)).toBeLessThan(cy(head));
      else expect(cy(k)).toBeGreaterThan(cy(head));
    });
    // the first bone is the closest one to the head
    expect(cx(kids[0]!)).toBeGreaterThan(cx(kids[2]!));
    expect(cx(kids[1]!)).toBeGreaterThan(cx(kids[3]!));
  });

  it('draws a spine and one slanted bone per main topic', () => {
    const bones = result.connectors.filter((c) => c.shape === 'fishbone-bone');
    expect(bones).toHaveLength(5);
    for (const b of bones.slice(1)) {
      const [s, e] = b.points as [{ x: number; y: number }, { x: number; y: number }];
      expect(s.y).toBe(cy(head));
      expect(e.x).toBeLessThan(s.x); // leans away from the head
    }
  });
});

describeFixtures(['Fisch'], 'vertical timeline (Fisch.xmind, Map 3)', () => {
  const wb = fish();
  const sheet = wb.sheets[2]!;
  const { result, warnings } = layoutSheetWithWarnings(sheet, options);
  const root = result.topics.get(sheet.rootTopic.id)!;
  const kids = sheet.rootTopic.children.attached.map((k) => result.topics.get(k.id)!);

  it('knows the structure', () => expect(warnings).toEqual([]));

  it('stacks the main topics below the central one, centred under it', () => {
    let y = cy(root);
    for (const k of kids) {
      expect(cx(k)).toBe(cx(root));
      expect(cy(k)).toBeGreaterThan(y);
      y = cy(k);
    }
  });

  it('joins them with one line, one piece per topic', () => {
    const lines = result.connectors;
    expect(lines).toHaveLength(4);
    expect(lines[1]!.points[0]!.y).toBe(kids[0]!.rect.y + kids[0]!.rect.height);
  });
});
