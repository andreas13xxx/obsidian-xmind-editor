import { describe, expect, it } from 'vitest';
import { buildSheetIndex } from '../../src/render/style';
import { createTopic } from '../../src/model/types';
import type { Topic } from '../../src/model/types';
import { makeSheet } from './helpers';

type Numbering = NonNullable<Topic['numbering']>;
const num = (n: Partial<Numbering>): Numbering => ({ extra: {}, ...n }) as Numbering;

/** Root with `count` attached children; returns the root and the children. */
function tree(count: number, rootNumbering?: Numbering) {
  const root = createTopic('Root', rootNumbering ? { numbering: rootNumbering } : {});
  const kids = Array.from({ length: count }, (_, i) => createTopic(`K${i + 1}`));
  root.children.attached.push(...kids);
  return { root, kids };
}

const labels = (root: Topic, kids: Topic[]) => {
  const idx = buildSheetIndex(makeSheet(root));
  return kids.map((k) => idx.numbering.get(k.id));
};

describe('numbering formats (XMind 27 patterns)', () => {
  it.each([
    ['numeral-arabic', ['1.', '2.', '3.']],
    ['alphabet-lowercase', ['a.', 'b.', 'c.']],
    ['alphabet-uppercase', ['A.', 'B.', 'C.']],
    ['numeral-roman', ['I.', 'II.', 'III.']],
  ])('%s', (format, expected) => {
    const { root, kids } = tree(3, num({ format }));
    expect(labels(root, kids)).toEqual(expected);
  });

  it.each([
    ['org.xmind.numbering.arabic', ['1.', '2.']],
    ['org.xmind.numbering.lowercase', ['a.', 'b.']],
    ['org.xmind.numbering.uppercase', ['A.', 'B.']],
    ['org.xmind.numbering.roman', ['I.', 'II.']],
  ])('XMind 8 id %s', (format, expected) => {
    const { root, kids } = tree(2, num({ format }));
    expect(labels(root, kids)).toEqual(expected);
  });

  it('does not number with an unknown format', () => {
    const { root, kids } = tree(2, num({ format: 'lowercase-alpha' }));
    expect(labels(root, kids)).toEqual([undefined, undefined]);
  });

  it('does not number without a numbering', () => {
    const { root, kids } = tree(2);
    expect(labels(root, kids)).toEqual([undefined, undefined]);
  });

  it('counts past 26 letters (z, aa, ab) and large roman numbers', () => {
    const { root, kids } = tree(28, num({ format: 'alphabet-lowercase' }));
    expect(labels(root, kids).slice(25)).toEqual(['z.', 'aa.', 'ab.']);
    const r = tree(14, num({ format: 'numeral-roman' }));
    expect(labels(r.root, r.kids).slice(3, 4).concat(labels(r.root, r.kids).slice(8, 9), labels(r.root, r.kids).slice(13))).toEqual(['IV.', 'IX.', 'XIV.']);
  });
});

describe('numbering prefix and suffix', () => {
  it('uses a custom suffix', () => {
    const { root, kids } = tree(2, num({ format: 'numeral-arabic', suffix: ')' }));
    expect(labels(root, kids)).toEqual(['1)', '2)']);
  });

  it('uses a prefix', () => {
    const { root, kids } = tree(2, num({ format: 'numeral-arabic', prefix: '(', suffix: ')' }));
    expect(labels(root, kids)).toEqual(['(1)', '(2)']);
  });

  it('allows an empty suffix', () => {
    const { root, kids } = tree(2, num({ format: 'numeral-arabic', suffix: '' }));
    expect(labels(root, kids)).toEqual(['1', '2']);
  });
});

describe('numbering of deeper levels', () => {
  it('numbers all descendants as 1.1., 1.2., ... under a numbered topic', () => {
    const { root, kids } = tree(2, num({ format: 'numeral-arabic' }));
    const g = [createTopic('G1'), createTopic('G2')];
    kids[1]!.children.attached.push(...g);
    const idx = buildSheetIndex(makeSheet(root));
    expect(g.map((t) => idx.numbering.get(t.id))).toEqual(['2.1.', '2.2.']);
  });

  it('does not number the topic that carries the numbering', () => {
    const { root } = tree(1, num({ format: 'numeral-arabic' }));
    expect(buildSheetIndex(makeSheet(root)).numbering.has(root.id)).toBe(false);
  });

  it('stops where a child switches numbering off with an unknown format', () => {
    const { root, kids } = tree(1, num({ format: 'numeral-arabic' }));
    const g = createTopic('G');
    kids[0]!.numbering = num({ format: 'none' });
    kids[0]!.children.attached.push(g);
    const idx = buildSheetIndex(makeSheet(root));
    expect(idx.numbering.get(kids[0]!.id)).toBe('1.');
    expect(idx.numbering.has(g.id)).toBe(false);
  });

  it('does not number floating topics, callouts or summaries', () => {
    const { root } = tree(1, num({ format: 'numeral-arabic' }));
    const f = createTopic('F');
    const c = createTopic('C');
    const s = createTopic('S');
    root.children.detached.push(f);
    root.children.callout.push(c);
    root.children.summary.push(s);
    const idx = buildSheetIndex(makeSheet(root));
    for (const t of [f, c, s]) expect(idx.numbering.has(t.id)).toBe(false);
  });
});

describe('numbering set on the topics themselves (XMind 27, tiered flag)', () => {
  it('numbers each topic by its own pattern when tiered is false', () => {
    const { root, kids } = tree(2);
    for (const k of kids) k.numbering = num({ format: 'alphabet-uppercase', tiered: false });
    expect(labels(root, kids)).toEqual(['A.', 'B.']);
  });

  it('prefixes the parent number when tiered is true', () => {
    const { root, kids } = tree(1);
    kids[0]!.numbering = num({ format: 'numeral-arabic', tiered: false });
    const g = [createTopic('G1'), createTopic('G2')];
    g.forEach((t) => (t.numbering = num({ format: 'numeral-arabic', tiered: true })));
    kids[0]!.children.attached.push(...g);
    const idx = buildSheetIndex(makeSheet(root));
    expect(idx.numbering.get(kids[0]!.id)).toBe('1.');
    expect(g.map((t) => idx.numbering.get(t.id))).toEqual(['1.1.', '1.2.']);
  });

  it('numbers only the topics that carry the numbering', () => {
    const { root, kids } = tree(2);
    kids[0]!.numbering = num({ format: 'numeral-arabic', tiered: false });
    expect(labels(root, kids)).toEqual(['1.', undefined]);
  });
});
