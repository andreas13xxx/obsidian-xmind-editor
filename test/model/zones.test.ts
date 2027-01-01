import { describe, expect, it } from 'vitest';
import { addZone, adoptInZones, compositeCommand, createCommandStack, createTopic, moveZone, removeZone, renameZone, resizeZone, setZoneFolded, zoneMembers } from '../../src/model';
import { expectUndoRedo, makeWorkbook, sheetOf } from './helpers';

/** Two floating topics f1, f2 (with a position) and f3 (without one). */
function withFloating() {
  const wb = makeWorkbook();
  const s = sheetOf(wb);
  s.rootTopic.children.detached = [
    createTopic('F1', { id: 'f1', position: { x: 100, y: -200 } }),
    createTopic('F2', { id: 'f2', position: { x: 300, y: -200 } }),
    createTopic('F3', { id: 'f3' }),
  ];
  return { wb, s };
}

describe('zones', () => {
  it('adds a zone with a frame, a title and items, and undoes it', () => {
    const { wb, s } = withFloating();
    const cmd = addZone(s.id, { title: 'Plan', frame: { x: 40.4, y: -260, width: 400, height: 120 }, items: ['f1', 'f2', 'nope'] });
    expectUndoRedo(wb, cmd);
    const z = s.zones[0]!;
    expect(z.id).toBe(cmd.zoneId);
    expect(z.extra).toMatchObject({ title: 'Plan', position: { x: 40, y: -260 }, size: { width: 400, height: 120 }, items: ['f1', 'f2'] });
  });

  it('moves a zone with its topics and the zones that lie inside its frame, not with the ones outside', () => {
    const { wb, s } = withFloating();
    const stack = createCommandStack(wb);
    const inner = addZone(s.id, { frame: { x: 60, y: -240, width: 100, height: 80 }, items: ['f1'] });
    const other = addZone(s.id, { frame: { x: 500, y: -240, width: 100, height: 80 }, items: ['f3'] });
    stack.execute(addZone(s.id, { title: 'Outer', frame: { x: 0, y: -300, width: 400, height: 200 }, items: ['f2'] }));
    stack.execute(inner);
    stack.execute(other);
    const outer = s.zones[0]!.id;
    expect(zoneMembers(s, outer)).toEqual({ topics: ['f2', 'f1'], zones: [inner.zoneId] });
    expectUndoRedo(wb, moveZone(s.id, outer, 10, 20), stack);
    expect(s.zones.map((z) => z.extra.position)).toEqual([{ x: 10, y: -280 }, { x: 70, y: -220 }, { x: 500, y: -240 }]);
    const pos = (id: string) => s.rootTopic.children.detached.find((t) => t.id === id)!.position;
    expect(pos('f1')).toEqual({ x: 110, y: -180 });
    expect(pos('f2')).toEqual({ x: 310, y: -180 });
    expect(pos('f3')).toBeUndefined();
  });

  it('moves only the inner zone when that one is dragged', () => {
    const { wb, s } = withFloating();
    const stack = createCommandStack(wb);
    stack.execute(addZone(s.id, { frame: { x: 0, y: -300, width: 400, height: 200 }, items: ['f2'] }));
    const inner = addZone(s.id, { frame: { x: 60, y: -240, width: 100, height: 80 }, items: ['f1'] });
    stack.execute(inner);
    stack.execute(moveZone(s.id, inner.zoneId, -5, 5));
    expect(s.zones[0]!.extra.position).toEqual({ x: 0, y: -300 });
    expect(s.rootTopic.children.detached.find((t) => t.id === 'f2')!.position).toEqual({ x: 300, y: -200 });
    expect(s.rootTopic.children.detached.find((t) => t.id === 'f1')!.position).toEqual({ x: 95, y: -195 });
  });

  it('finds the zones inside a zone by the frames it is given (a zone that fits its content)', () => {
    const { wb, s } = withFloating();
    const stack = createCommandStack(wb);
    stack.execute(addZone(s.id, { frame: { x: 0, y: 0, width: 10, height: 10 } }));
    stack.execute(addZone(s.id, { frame: { x: 100, y: 100, width: 50, height: 50 } }));
    const [a, b] = s.zones.map((z) => z.id) as [string, string];
    expect(zoneMembers(s, a).zones).toEqual([]);
    expect(zoneMembers(s, a, new Map([[a, { x: 0, y: 0, width: 300, height: 300 }]])).zones).toEqual([b]);
  });

  it('renames a zone, an empty title removes the title', () => {
    const { wb, s } = withFloating();
    const stack = createCommandStack(wb);
    stack.execute(addZone(s.id, { title: 'A', frame: { x: 0, y: 0, width: 100, height: 100 } }));
    const id = s.zones[0]!.id;
    expectUndoRedo(wb, renameZone(s.id, id, 'B'), stack);
    expect(s.zones[0]!.extra.title).toBe('B');
    stack.execute(renameZone(s.id, id, ''));
    expect(s.zones[0]!.extra).not.toHaveProperty('title');
  });

  it('removes a zone but not its topics, and takes it out of the layer order', () => {
    const { wb, s } = withFloating();
    const stack = createCommandStack(wb);
    const first = addZone(s.id, { frame: { x: 60, y: -240, width: 100, height: 80 }, items: ['f1'] });
    stack.execute(first);
    stack.execute(addZone(s.id, { frame: { x: 0, y: -300, width: 200, height: 200 } }));
    expect(s.extra.arrangeableLayerOrder).toEqual([s.rootTopic.id, first.zoneId, s.zones[1]!.id]);
    expectUndoRedo(wb, removeZone(s.id, first.zoneId), stack);
    expect(s.zones).toHaveLength(1);
    expect(s.extra.arrangeableLayerOrder).toEqual([s.rootTopic.id, s.zones[0]!.id]);
    expect(s.rootTopic.children.detached).toHaveLength(3);
  });

  it('refuses a zone that is not there', () => {
    const { wb, s } = withFloating();
    expect(() => createCommandStack(wb).execute(moveZone(s.id, 'nope', 1, 1))).toThrow(/not found/);
  });
});

describe('zones: size, fold, membership', () => {
  it('resizes a zone and keeps its corner; a size below 40 is raised to 40', () => {
    const { wb, s } = withFloating();
    const stack = createCommandStack(wb);
    stack.execute(addZone(s.id, { frame: { x: 10, y: 20, width: 100, height: 100 } }));
    expectUndoRedo(wb, resizeZone(s.id, s.zones[0]!.id, 250.4, 10), stack);
    expect(s.zones[0]!.extra).toMatchObject({ position: { x: 10, y: 20 }, size: { width: 250, height: 40 } });
  });

  it('folds and unfolds a zone', () => {
    const { wb, s } = withFloating();
    const stack = createCommandStack(wb);
    stack.execute(addZone(s.id, { frame: { x: 0, y: 0, width: 100, height: 100 } }));
    const id = s.zones[0]!.id;
    expectUndoRedo(wb, setZoneFolded(s.id, id, true), stack);
    expect(s.zones[0]!.extra.folded).toBe(true);
    stack.execute(setZoneFolded(s.id, id, false));
    expect(s.zones[0]!.extra).not.toHaveProperty('folded');
  });

  it('takes a topic into the smallest zone round it, and out of a zone it has left', () => {
    const { wb, s } = withFloating();
    const stack = createCommandStack(wb);
    // f1 (100,-200) lies in both zones; f2 (300,-200) only in the big one; f3 has no position
    const small = addZone(s.id, { frame: { x: 50, y: -250, width: 100, height: 100 } });
    stack.execute(small);
    stack.execute(addZone(s.id, { frame: { x: 0, y: -300, width: 400, height: 200 } }));
    const big = s.zones[1]!.id;
    expectUndoRedo(wb, adoptInZones(s.id, ['f1', 'f2', 'f3']), stack);
    expect(s.zones[0]!.extra.items).toEqual(['f1']);
    expect(s.zones.find((z) => z.id === big)!.extra.items).toEqual(['f2']);
    // f1 is dragged out of the small zone, still inside the big one
    s.rootTopic.children.detached[0]!.position = { x: 250, y: -120 };
    stack.execute(adoptInZones(s.id, ['f1']));
    expect(s.zones[0]!.extra.items).toEqual([]);
    expect(s.zones.find((z) => z.id === big)!.extra.items).toEqual(['f2', 'f1']);
    // and out of every zone
    s.rootTopic.children.detached[0]!.position = { x: 900, y: 900 };
    stack.execute(adoptInZones(s.id, ['f1']));
    expect(s.zones.find((z) => z.id === big)!.extra.items).toEqual(['f2']);
  });

  it('does not put a topic into a folded zone', () => {
    const { wb, s } = withFloating();
    const stack = createCommandStack(wb);
    stack.execute(addZone(s.id, { frame: { x: 0, y: -300, width: 400, height: 200 } }));
    stack.execute(setZoneFolded(s.id, s.zones[0]!.id, true));
    stack.execute(adoptInZones(s.id, ['f1']));
    expect(s.zones[0]!.extra.items).toEqual([]);
  });
});

describe('zones: frames, layers', () => {
  it('keeps zone ids out of items, and a new zone goes on top of the layer order', () => {
    const { wb, s } = withFloating();
    const stack = createCommandStack(wb);
    const z1 = addZone(s.id, { frame: { x: 0, y: -300, width: 600, height: 400 }, items: ['f2'] });
    stack.execute(z1);
    const z2 = addZone(s.id, { frame: { x: 100, y: -250, width: 100, height: 100 }, items: ['f1', z1.zoneId] });
    stack.execute(z2);
    expect(s.zones[1]!.extra.items).toEqual(['f1']);
    expect(s.extra.arrangeableLayerOrder).toEqual([s.rootTopic.id, z1.zoneId, z2.zoneId]);
  });

  it('uses the frames it is given, for a zone that is drawn from its topics', () => {
    const { wb, s } = withFloating();
    const stack = createCommandStack(wb);
    stack.execute(addZone(s.id, { frame: { x: 900, y: 900, width: 10, height: 10 } }));
    // f1 (100,-200) is not in the stored frame, but it is in the drawn one
    stack.execute(adoptInZones(s.id, ['f1'], new Map([[s.zones[0]!.id, { x: 0, y: -300, width: 400, height: 200 }]])));
    expect(s.zones[0]!.extra.items).toEqual(['f1']);
  });

  it('resizing by hand ends the fitting to the content and can set the corner', () => {
    const { wb, s } = withFloating();
    const stack = createCommandStack(wb);
    stack.execute(addZone(s.id, { frame: { x: 0, y: 0, width: 50, height: 50 } }));
    s.zones[0]!.extra.autoFitContent = true;
    stack.execute(resizeZone(s.id, s.zones[0]!.id, 300, 200, { x: -20, y: -30 }));
    expect(s.zones[0]!.extra).toMatchObject({ position: { x: -20, y: -30 }, size: { width: 300, height: 200 } });
    expect(s.zones[0]!.extra).not.toHaveProperty('autoFitContent');
  });

  it('ignores an item that is no longer a floating topic (moved into a branch)', () => {
    const { wb, s } = withFloating();
    const stack = createCommandStack(wb);
    stack.execute(addZone(s.id, { frame: { x: 0, y: -300, width: 400, height: 200 }, items: ['f1', 'f2'] }));
    const [moved] = s.rootTopic.children.detached.splice(0, 1);
    s.rootTopic.children.attached.push(moved!);
    expect(zoneMembers(s, s.zones[0]!.id).topics).toEqual(['f2']);
  });

  it('leaves a zone without a frame alone when a topic is adopted elsewhere', () => {
    const { wb, s } = withFloating();
    const stack = createCommandStack(wb);
    stack.execute(addZone(s.id, { frame: { x: 0, y: -300, width: 400, height: 200 } }));
    s.zones.push({ id: 'nofr', extra: { items: ['f1'] } });
    stack.execute(adoptInZones(s.id, ['f1']));
    expect(s.zones[1]!.extra.items).toEqual(['f1']);
    expect(s.zones[0]!.extra.items).toEqual(['f1']);
  });
});
