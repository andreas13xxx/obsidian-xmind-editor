import { xmindSplit } from '../../src/layout/flow';
import { describe, expect, it } from 'vitest';
import { effectiveStructure, layoutSheet, layoutSheetWithWarnings, neighbor } from '../../src/layout';
import { STRUCTURE_DEFS as SUPPORTED_STRUCTURES } from '../../src/layout/engines';
import type { PlacedTopic } from '../../src/layout';
import { cx, cy, options, overlappingPairs, sheetOf, T } from './helpers';

function tree(structure: string) {
  return T('root', [
    T('a', [T('a1'), T('a2'), T('a3')]),
    T('b', [T('b1'), T('b2')]),
    T('c'),
    T('d', [T('d1')]),
  ], { structureClass: structure });
}

function get(r: ReturnType<typeof layoutSheet>, id: string): PlacedTopic {
  const p = r.topics.get(id);
  if (!p) throw new Error(`missing ${id}`);
  return p;
}

describe('every structure', () => {
  for (const s of SUPPORTED_STRUCTURES) {
    it(`${s.id}: no overlap, connectors for each child, deterministic`, () => {
      const sheet = sheetOf(tree(s.id));
      const r = layoutSheet(sheet, options);
      expect(r.topics.size).toBe(11);
      expect(overlappingPairs(r)).toEqual([]);
      if (s.id.includes('brace')) {
        // one curly brace per parent (root, a, b, d) instead of a line per child
        expect(r.connectors.filter((c) => c.shape !== 'bracket')).toHaveLength(0);
        expect(r.connectors.filter((c) => c.shape === 'bracket')).toHaveLength(4);
      } else if (s.id.includes('fishbone')) {
        // a line per child plus the spine of the head
        expect(r.connectors).toHaveLength(11);
      } else if (s.id === 'org.xmind.ui.timeline.vertical' || s.id === 'org.xmind.ui.timeline.vertical.btt') {
        // a line per child plus the axis
        expect(r.connectors).toHaveLength(11);
      } else if (s.id.includes('timeline.sided.horizontal')) {
        // the axis, an arrow per stop (4) and a line per child of a stop (6)
        expect(r.connectors).toHaveLength(11);
      } else if (/^org\.xmind\.ui\.timeline\.horizontal(\.rtl)?$/.test(s.id)) {
        // the axis and a line per child of a stop (6); the stops sit on the axis and have no stub of their own
        expect(r.connectors).toHaveLength(7);
      } else expect(r.connectors.filter((c) => c.shape !== 'bracket')).toHaveLength(10);
      const again = layoutSheet(sheet, options);
      expect([...again.topics.values()].map((p) => p.rect)).toEqual([...r.topics.values()].map((p) => p.rect));
      // parent-child gap is at least hGap in the growing direction
      for (const p of r.topics.values()) {
        if (!p.parentId) continue;
        const par = get(r, p.parentId);
        // the free timeline was measured on XMind: its stages sit 16px beside the axis; a fishbone without a theme hangs its
        // first sub-topic close below the main topic (XMind 27, fishbone.leftHeaded in structures.xmind)
        if (s.id.includes('fishbone') || s.id.includes('tree') || s.id.startsWith('org.xmind.ui.timeline.vertical') || /^org\.xmind\.ui\.timeline\.horizontal(\.rtl)?$/.test(s.id)) continue;
        const dx = Math.max(p.rect.x - (par.rect.x + par.rect.width), par.rect.x - (p.rect.x + p.rect.width));
        const dy = Math.max(p.rect.y - (par.rect.y + par.rect.height), par.rect.y - (p.rect.y + p.rect.height));
        expect(Math.max(dx, dy)).toBeGreaterThanOrEqual(options.hGap - 0.001);
      }
    });
  }
});

describe('sides', () => {
  it('logic.right puts children right, vertically centered on the parent', () => {
    const r = layoutSheet(sheetOf(tree('org.xmind.ui.logic.right')), options);
    const root = get(r, 'root');
    for (const id of ['a', 'b', 'c', 'd']) expect(cx(get(r, id))).toBeGreaterThan(cx(root));
    const ys = ['a', 'b', 'c', 'd'].map((i) => cy(get(r, i)));
    expect(ys).toEqual([...ys].sort((p, q) => p - q));
    expect(get(r, 'a').side).toBe('right');
  });
  it('logic.left puts children left', () => {
    const r = layoutSheet(sheetOf(tree('org.xmind.ui.logic.left')), options);
    for (const id of ['a', 'b', 'c', 'd']) expect(cx(get(r, id))).toBeLessThan(cx(get(r, 'root')));
  });
  it('org-chart.down / up', () => {
    const d = layoutSheet(sheetOf(tree('org.xmind.ui.org-chart.down')), options);
    expect(cy(get(d, 'a'))).toBeGreaterThan(cy(get(d, 'root')));
    expect(cx(get(d, 'a'))).toBeLessThan(cx(get(d, 'b')));
    const u = layoutSheet(sheetOf(tree('org.xmind.ui.org-chart.up')), options);
    expect(cy(get(u, 'a'))).toBeLessThan(cy(get(u, 'root')));
  });
  it('tree.right: children below and indented; tree.left mirrored', () => {
    const r = layoutSheet(sheetOf(tree('org.xmind.ui.tree.right')), options);
    expect(cy(get(r, 'a'))).toBeGreaterThan(cy(get(r, 'root')));
    expect(get(r, 'a').rect.x).toBeGreaterThan(get(r, 'root').rect.x);
    const l = layoutSheet(sheetOf(tree('org.xmind.ui.tree.left')), options);
    expect(get(l, 'a').rect.x + get(l, 'a').rect.width).toBeLessThan(get(l, 'root').rect.x + get(l, 'root').rect.width);
  });
  it('brace emits a bracket connector', () => {
    const r = layoutSheet(sheetOf(tree('org.xmind.ui.brace.right')), options);
    expect(r.connectors.some((c) => c.shape === 'bracket' && c.points.length === 3)).toBe(true);
  });
});

describe('map structures', () => {
  const sideOf = (r: ReturnType<typeof layoutSheet>, id: string) => (cx(get(r, id)) > 0 ? 'right' : 'left');
  it('unbalanced honours right-number', () => {
    const root = tree('org.xmind.ui.map.unbalanced');
    root.extra['extensions'] = [{ provider: 'org.xmind.ui.map.unbalanced', content: [{ name: 'right-number', content: '1' }] }];
    const r = layoutSheet(sheetOf(root), options);
    expect(['a', 'b', 'c', 'd'].map((i) => sideOf(r, i))).toEqual(['right', 'left', 'left', 'left']);
    // left subtree children grow left
    expect(cx(get(r, 'b1'))).toBeLessThan(cx(get(r, 'b')));
  });
  it('unbalanced default is ceil(n/2) on the right; left bottom->top like XMind', () => {
    const r = layoutSheet(sheetOf(tree('org.xmind.ui.map.unbalanced')), options);
    expect(['a', 'b', 'c', 'd'].map((i) => sideOf(r, i))).toEqual(['right', 'right', 'left', 'left']);
    expect(cy(get(r, 'c'))).toBeGreaterThan(cy(get(r, 'd')));
  });
  it('map looks like clockwise in XMind 27 (Strukturen-Test.xmind)', () => {
    const r = layoutSheet(sheetOf(tree('org.xmind.ui.map')), options);
    expect(['a', 'b', 'c', 'd'].map((i) => sideOf(r, i))).toEqual(['right', 'right', 'left', 'left']);
  });
  it('clockwise: right top->bottom, then left bottom->top', () => {
    const r = layoutSheet(sheetOf(tree('org.xmind.ui.map.clockwise')), options);
    expect(['a', 'b', 'c', 'd'].map((i) => sideOf(r, i))).toEqual(['right', 'right', 'left', 'left']);
    expect(cy(get(r, 'a'))).toBeLessThan(cy(get(r, 'b')));
    expect(cy(get(r, 'c'))).toBeGreaterThan(cy(get(r, 'd')));
  });
  it('anticlockwise looks like clockwise in XMind 27 (Strukturen-Test.xmind)', () => {
    const r = layoutSheet(sheetOf(tree('org.xmind.ui.map.anticlockwise')), options);
    expect(cy(get(r, 'a'))).toBeLessThan(cy(get(r, 'b')));
    expect(cy(get(r, 'c'))).toBeGreaterThan(cy(get(r, 'd')));
  });
});

describe('nesting, folding, floating', () => {
  it('a child with its own structure switches engine for its subtree', () => {
    const root = T('root', [T('a', [T('a1'), T('a2')], { structureClass: 'org.xmind.ui.org-chart.down' })], {
      structureClass: 'org.xmind.ui.logic.right',
    });
    const r = layoutSheet(sheetOf(root), options);
    expect(cy(get(r, 'a1'))).toBe(cy(get(r, 'a2')));
    expect(cy(get(r, 'a1'))).toBeGreaterThan(cy(get(r, 'a')));
    expect(overlappingPairs(r)).toEqual([]);
  });
  it('folded topics hide their children', () => {
    const root = tree('org.xmind.ui.logic.right');
    root.children.attached[0]!.folded = true;
    const r = layoutSheet(sheetOf(root), options);
    expect(r.topics.has('a')).toBe(true);
    expect(r.topics.has('a1')).toBe(false);
  });
  it('floating topics sit at their position relative to the root center', () => {
    const root = tree('org.xmind.ui.map.unbalanced');
    root.children.detached = [T('f', [T('f1')], { position: { x: -300, y: 200 } })];
    const r = layoutSheet(sheetOf(root), options);
    expect(cx(get(r, 'f'))).toBe(-300);
    expect(cy(get(r, 'f'))).toBe(200);
    expect(get(r, 'f').role).toBe('floating');
    expect(cx(get(r, 'f1'))).toBeLessThan(-300);
  });
  it('a floating topic that would land on a branch moves away until it is free', () => {
    const root = tree('org.xmind.ui.logic.right');
    const a = get(layoutSheet(sheetOf(tree('org.xmind.ui.logic.right')), options), 'a');
    root.children.detached = [T('f', [T('f1')], { position: { x: cx(a), y: cy(a) } })];
    const r = layoutSheet(sheetOf(root), options);
    expect(cy(get(r, 'f'))).not.toBe(cy(a));
    expect(overlappingPairs(r)).toEqual([]);
  });
  it('unknown structureClass falls back and warns', () => {
    const { result, warnings } = layoutSheetWithWarnings(sheetOf(tree('org.xmind.ui.bogus')), options);
    expect(result.topics.size).toBe(11);
    expect(warnings[0]).toMatch(/bogus/);
  });
});

describe('summaries, boundaries, callouts', () => {
  it('summary bracket sits beyond the range, summary topic beyond it', () => {
    const root = tree('org.xmind.ui.logic.right');
    root.summaries = [{ id: 'sm', range: { start: 0, end: 1 }, topicId: 'S', extra: {} }];
    root.children.summary = [T('S')];
    const r = layoutSheet(sheetOf(root), options);
    expect(r.summaries).toHaveLength(1);
    const maxRight = Math.max(...['a', 'b', 'a1', 'b1'].map((i) => get(r, i).rect.x + get(r, i).rect.width));
    const br = r.summaries[0]!.bracket;
    expect(Math.min(...br.map((p) => p.x))).toBeGreaterThan(maxRight);
    expect(get(r, 'S').rect.x).toBeGreaterThan(Math.max(...br.map((p) => p.x)));
    expect(overlappingPairs(r)).toEqual([]);
  });
  it('boundaries enclose their range / the whole subtree', () => {
    const root = tree('org.xmind.ui.logic.right');
    root.boundaries = [{ id: 'b1', range: { start: 0, end: 1 }, extra: {} }];
    root.children.attached[2]!.boundaries = [{ id: 'b2', range: 'master', extra: {} }];
    const r = layoutSheet(sheetOf(root), options);
    const b1 = r.boundaries.find((b) => b.id === 'b1')!.rect;
    for (const id of ['a', 'a1', 'a3', 'b', 'b2']) {
      const q = get(r, id).rect;
      expect(q.x).toBeGreaterThanOrEqual(b1.x);
      expect(q.y).toBeGreaterThanOrEqual(b1.y);
      expect(q.x + q.width).toBeLessThanOrEqual(b1.x + b1.width);
      expect(q.y + q.height).toBeLessThanOrEqual(b1.y + b1.height);
    }
    const b2 = r.boundaries.find((b) => b.id === 'b2')!.rect;
    const c = get(r, 'c').rect;
    expect(b2.x).toBeLessThan(c.x);
    expect(b2.width).toBeGreaterThan(c.width);
  });
  it('callouts are placed next to their parent', () => {
    const root = tree('org.xmind.ui.logic.right');
    root.children.attached[0]!.children.callout = [T('call')];
    const r = layoutSheet(sheetOf(root), options);
    const call = get(r, 'call');
    expect(call.role).toBe('callout');
    expect(call.parentId).toBe('a');
    expect(cy(call)).toBeLessThan(cy(get(r, 'a')));
    expect(overlappingPairs(r)).toEqual([]);
  });
});

describe('neighbor()', () => {
  const r = layoutSheet(sheetOf(tree('org.xmind.ui.map.unbalanced')), options);
  it('right on a right-side topic = first child, left = parent', () => {
    expect(neighbor(r, 'a', 'right')).toBe('a1');
    expect(neighbor(r, 'a', 'left')).toBe('root');
    expect(neighbor(r, 'a1', 'left')).toBe('a');
  });
  it('up/down = previous/next sibling', () => {
    expect(neighbor(r, 'a', 'down')).toBe('b');
    expect(neighbor(r, 'b', 'up')).toBe('a');
    expect(neighbor(r, 'a2', 'down')).toBe('a3');
  });
  it('left-side topics mirror', () => {
    expect(neighbor(r, 'c', 'left')).toBeUndefined(); // leaf
    expect(neighbor(r, 'd', 'left')).toBe('d1');
    expect(neighbor(r, 'd', 'right')).toBe('root');
  });
  it('from the root, picks the child on that side', () => {
    expect(['a', 'b']).toContain(neighbor(r, 'root', 'right'));
    expect(['c', 'd']).toContain(neighbor(r, 'root', 'left'));
  });
  it('falls back to the nearest topic when there is no sibling', () => {
    const n = neighbor(r, 'a3', 'down');
    expect(n).toBeDefined();
    expect(n).not.toBe('a3');
  });
  it('org chart: down = child, left/right = siblings', () => {
    const o = layoutSheet(sheetOf(tree('org.xmind.ui.org-chart.down')), options);
    expect(neighbor(o, 'root', 'down')).toBeDefined();
    expect(neighbor(o, 'a', 'down')).toBe('a1');
    expect(neighbor(o, 'a', 'right')).toBe('b');
    expect(neighbor(o, 'a', 'up')).toBe('root');
  });
});

describe('brace structure', () => {
  it('gives each brace [tip, top, bottom]: tip toward the parent, spine through the children centres', () => {
    const r = layoutSheet(sheetOf(tree('org.xmind.ui.brace.right')), options);
    const root = get(r, 'root');
    const brace = r.connectors.find((c) => c.fromId === 'root' && c.shape === 'bracket');
    expect(brace?.points).toHaveLength(3);
    const [tip, top, bottom] = brace!.points as [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }];
    expect(top.x).toBe(bottom.x);
    expect(tip.x).toBeLessThan(top.x);
    expect(tip.x).toBeGreaterThan(root.rect.x + root.rect.width);
    expect(top.y).toBeCloseTo(cy(get(r, 'a')));
    expect(bottom.y).toBeCloseTo(cy(get(r, 'd')));
    expect(tip.y).toBeCloseTo((top.y + bottom.y) / 2);
    // main topics sit further from the central topic than subtopics from their parent
    const rootGap = get(r, 'a').rect.x - (root.rect.x + root.rect.width);
    const subGap = get(r, 'a1').rect.x - (get(r, 'a').rect.x + get(r, 'a').rect.width);
    expect(rootGap).toBeGreaterThan(subGap);
  });
  it('spaces main topics wider than subtopics', () => {
    const r = layoutSheet(sheetOf(tree('org.xmind.ui.logic.right')), options);
    const mainGap = get(r, 'b').rect.y - (get(r, 'a').rect.y + get(r, 'a').rect.height);
    const subGap = get(r, 'a2').rect.y - (get(r, 'a1').rect.y + get(r, 'a1').rect.height);
    expect(mainGap).toBeGreaterThan(subGap);
  });
});

describe('clockwise map split', () => {
  const sideOf = (r: ReturnType<typeof layoutSheet>, id: string) => (cx(get(r, id)) > 0 ? 'right' : 'left');
  it('fills the right side until it holds half of the height (tall first topic keeps the right side short)', () => {
    const root = T('root');
    const big = T('big', Array.from({ length: 8 }, (_, i) => T(`k${i}`)));
    root.children.attached = [T('a'), big, T('c'), T('d'), T('e'), T('f')];
    root.structureClass = 'org.xmind.ui.map.clockwise';
    const r = layoutSheet(sheetOf(root), options);
    expect(['a', 'big', 'c', 'd', 'e', 'f'].map((i) => sideOf(r, i))).toEqual(['right', 'right', 'left', 'left', 'left', 'left']);
  });
});

describe('effectiveStructure', () => {
  it('takes the own id, else the nearest ancestor, else the default', () => {
    const own = sheetOf(T('root', [T('a', [T('a1')], { structureClass: 'org.xmind.ui.tree.right' }), T('b')], { structureClass: 'org.xmind.ui.logic.left' }));
    expect(effectiveStructure(own, 'root')).toBe('org.xmind.ui.logic.left');
    expect(effectiveStructure(own, 'a1')).toBe('org.xmind.ui.tree.right');
    expect(effectiveStructure(own, 'b')).toBe('org.xmind.ui.logic.left');
    const none = sheetOf(T('root', [T('a')]));
    expect(effectiveStructure(none, 'a')).toBe('org.xmind.ui.map.unbalanced');
  });
});

describe('XMind 27 structures seen in Strukturen-Test-2.xmind', () => {
  const kids = (): ReturnType<typeof T>[] => [T('a', [T('a1')]), T('b'), T('c')];
  const layout = (id: string) => layoutSheetWithWarnings(sheetOf(T('Root', kids(), { structureClass: `org.xmind.ui.${id}` })), options);

  it('knows the aliases without warnings', () => {
    for (const id of ['logic-chart.right', 'logic-chart.left', 'map.floating', 'map.unbalanced.symmetric', 'treetable.righttitle']) expect(layout(id).warnings).toEqual([]);
  });

  it('puts the first branch of tree.right.btt nearest the head, the others above it', () => {
    const { result } = layout('tree.right.btt');
    const y = (id: string) => result.topics.get(id)!.rect.y;
    expect(y('a')).toBeLessThan(y('Root'));
    expect(y('b')).toBeLessThan(y('a'));
    expect(y('c')).toBeLessThan(y('b'));
    // its sub-topic still hangs below it
    expect(y('a1')).toBeGreaterThan(y('a'));
  });

  it('alternates the stages of timeline.vertical.btt around an axis that goes up', () => {
    const { result } = layout('timeline.vertical.btt');
    const x = (id: string) => result.topics.get(id)!.rect.x;
    expect(x('a')).toBeGreaterThan(x('Root') + 1);
    expect(x('b') + result.topics.get('b')!.rect.width).toBeLessThanOrEqual(x('Root') + result.topics.get('Root')!.rect.width / 2 + 1);
    expect(result.topics.get('c')!.rect.y).toBeLessThan(result.topics.get('a')!.rect.y);
  });

  it('puts the title of treetable.righttitle at the right of the cells', () => {
    const { result } = layout('treetable.righttitle');
    expect(result.topics.get('Root')!.rect.x).toBeGreaterThan(result.topics.get('a')!.rect.x);
  });
});

describe('XMind 27 variants', () => {
  it('timeline.horizontal.rtl is the mirror image of timeline.horizontal', () => {
    const a = layoutSheet(sheetOf(tree('org.xmind.ui.timeline.horizontal')), options);
    const b = layoutSheet(sheetOf(tree('org.xmind.ui.timeline.horizontal.rtl')), options);
    for (const [id, p] of a.topics) {
      const q = get(b, id);
      expect(q.rect.x + q.rect.width).toBeCloseTo(-p.rect.x, 3);
      expect(q.rect.y).toBeCloseTo(p.rect.y, 3);
    }
  });

  it('timeline.through.vertical.btt puts the first stage nearest the head, above it', () => {
    const r = layoutSheet(sheetOf(tree('org.xmind.ui.timeline.through.vertical.btt')), options);
    expect(cy(get(r, 'a'))).toBeLessThan(cy(get(r, 'root')));
    expect(cy(get(r, 'b'))).toBeLessThan(cy(get(r, 'a')));
  });

  it('a symmetric stage sends half of its sub-topics left, from three on', async () => {
    const { symmetricLeft } = await import('../../src/layout/flow');
    expect([1, 2, 3, 4, 5, 6].map(symmetricLeft)).toEqual([0, 0, 1, 2, 2, 3]);
  });

  it('a symmetric timeline sends a sub-topic to the left', () => {
    const r = layoutSheet(sheetOf(tree('org.xmind.ui.timeline.through.symmetric.vertical')), options);
    expect(cx(get(r, 'a3'))).toBeLessThan(cx(get(r, 'a')));
    expect(cx(get(r, 'a1'))).toBeGreaterThan(cx(get(r, 'a')));
    expect(cx(get(r, 'b2'))).toBeGreaterThan(cx(get(r, 'b')));
  });
});

describe('grid.brainstorming.root', () => {
  it('lays the cells out in columns, with the sub-topics as cards inside their cell', () => {
    const root = T('root', [
      T('a', [T('a1'), T('a2'), T('a3')]),
      T('b', [T('b1', [T('b11')])]),
      T('c'),
      T('d'),
    ], { structureClass: 'org.xmind.ui.grid.brainstorming.root', extra: { extensions: [{ provider: 'org.xmind.ui.extended-style', content: { 'grid-number-of-columns': '3' } }] } });
    const r = layoutSheetWithWarnings(sheetOf(root), options);
    expect(r.warnings).toEqual([]);
    const l = r.result;
    expect(l.grids[0]?.look).toBe('brainstorm');
    expect(l.grids[0]?.lines).toHaveLength(4);
    expect(get(l, 'a').look).toBe('title');
    expect(get(l, 'a1').look).toBe('card');
    // the third box no longer fits next to the first two and wraps
    expect(get(l, 'a3').rect.y).toBeGreaterThan(get(l, 'a1').rect.y);
    expect(get(l, 'a3').rect.x).toBe(get(l, 'a1').rect.x);
    // a fourth cell starts the second row
    expect(get(l, 'd').rect.y).toBeGreaterThan(get(l, 'a').rect.y);
    expect(overlappingPairs(l)).toEqual([]);
  });
});

describe('treetable.bottomtitle', () => {
  it('puts the title bar under the table and right-aligns the leaves', () => {
    const r = layoutSheet(sheetOf(tree('org.xmind.ui.treetable.bottomtitle')), options);
    expect(get(r, 'root').rect.y).toBeGreaterThan(get(r, 'd').rect.y);
    expect(get(r, 'a1').textAlign).toBe('right');
    expect(get(r, 'a').textAlign).toBeUndefined();
  });
});

describe('legend without a stored position', () => {
  it('sits beside the map instead of on the central topic', () => {
    const root = T('root', [T('a', [], { markers: [{ markerId: 'priority-1', extra: {} }] } as never)], { structureClass: 'org.xmind.ui.logic.right' });
    const sheet = sheetOf(root);
    sheet.extra['legend'] = { visibility: 'visible' };
    const r = layoutSheet(sheet, options);
    const a = get(r, 'a').rect;
    expect(r.legend).toBeDefined();
    expect(r.legend!.x).toBeGreaterThanOrEqual(a.x + a.width + 40);
  });
});

describe('boundary title', () => {
  it('keeps room above a boundary for a title that wraps', () => {
    const gapFor = (title: string | undefined): number => {
      const a = T('a', [T('a1'), T('a2')]);
      a.boundaries = [{ id: 'bd', range: { start: 0, end: 1 }, ...(title && { title }), extra: {} } as never];
      const root = T('root', [T('above', [T('x1')]), a], { structureClass: 'org.xmind.ui.logic.right' });
      const r = layoutSheet(sheetOf(root), options);
      return r.boundaries[0]!.rect.y - (get(r, 'x1').rect.y + get(r, 'x1').rect.height);
    };
    // the long title needs several lines in this narrow boundary: the boundary moves down by about their height
    expect(gapFor('Ein langer Titel für einen schmalen Rahmen, der umbrechen muss') - gapFor(undefined)).toBeGreaterThan(40);
  });
});

describe('xmindSplit (XMind\'s own split of a map)', () => {
  it('keeps two small branches on the right', () => {
    expect(xmindSplit([60, 25], 12)).toBe(2);
  });
  it('deals tall branches from both ends', () => {
    expect(xmindSplit([300, 300, 300, 300], 12)).toBe(2);
    expect(xmindSplit([500], 12)).toBe(1);
    expect(xmindSplit([], 12)).toBe(0);
  });
});
