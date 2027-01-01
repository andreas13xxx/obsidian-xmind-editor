import { findSheet } from '../commands';
import type { SheetCommand } from '../stack';
import { findTopic } from '../tree';
import { newId } from '../types';
import type { Sheet, Zone } from '../types';
import type { WithId } from './util';
import { withId } from './util';

/** Frame of a new zone, in the coordinates of the floating topics (origin = centre of the central topic). */
export interface ZoneFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

const round = (n: number): number => Math.round(n);

function restoreLayers(sheet: Sheet, layers: unknown): void {
  if (layers === undefined) delete sheet.extra.arrangeableLayerOrder;
  else sheet.extra.arrangeableLayerOrder = structuredClone(layers);
}

/** A command that edits `sheet.zones`, the layer order and the positions of floating topics, and puts them back on undo. */
function zonesEdit(label: string, sheetId: string, apply: (sheet: Sheet) => void): SheetCommand {
  let before: { zones: Zone[]; positions: Map<string, unknown>; layers: unknown } | undefined;
  const positions = (sheet: Sheet): Map<string, unknown> => new Map(sheet.rootTopic.children.detached.map((t) => [t.id, structuredClone(t.position)]));
  return {
    label,
    sheetIds: [sheetId],
    do(wb) {
      const sheet = findSheet(wb, sheetId);
      const snap = { zones: structuredClone(sheet.zones), positions: positions(sheet), layers: structuredClone(sheet.extra.arrangeableLayerOrder) };
      try {
        apply(sheet);
      } catch (e) {
        sheet.zones = snap.zones;
        restoreLayers(sheet, snap.layers);
        throw e;
      }
      before = snap;
    },
    undo(wb) {
      if (!before) throw new Error(`Cannot undo "${label}" before it was done`);
      const sheet = findSheet(wb, sheetId);
      sheet.zones = structuredClone(before.zones);
      restoreLayers(sheet, before.layers);
      for (const t of sheet.rootTopic.children.detached) {
        const p = before.positions.get(t.id);
        if (p === undefined) delete t.position;
        else t.position = structuredClone(p) as NonNullable<typeof t.position>;
      }
    },
  };
}

function getZone(sheet: Sheet, id: string): Zone {
  const z = sheet.zones.find((x) => x.id === id);
  if (!z) throw new Error(`Zone ${id} not found`);
  return z;
}

/** A floating topic of the sheet (a zone's `items` may still name a topic that was moved into a branch or deleted). */
export function isFloating(sheet: Sheet, id: string): boolean {
  return sheet.rootTopic.children.detached.some((t) => t.id === id);
}

/** Where a zone lies: `frames` (as drawn, for zones that fit their content) wins over the stored position and size. */
function frameOf(z: Zone, frames?: ReadonlyMap<string, ZoneFrame>): ZoneFrame | undefined {
  const f = frames?.get(z.id);
  if (f) return f;
  const pos = z.extra.position as { x: number; y: number } | undefined;
  const size = z.extra.size as { width: number; height: number } | undefined;
  return pos && size && size.width > 0 && size.height > 0 ? { ...pos, ...size } : undefined;
}

/**
 * What a zone holds: its floating topics (`items`), and every zone that lies completely inside its frame, with the
 * topics of those. XMind 27 has no zone in a zone in its file (a topic belongs to one zone, `items` name topics): a zone
 * inside another is only a matter of where the frames lie, so that is how this plugin sees it too.
 */
export function zoneMembers(sheet: Sheet, zoneId: string, frames?: ReadonlyMap<string, ZoneFrame>): { topics: string[]; zones: string[] } {
  const zone = getZone(sheet, zoneId);
  const box = frameOf(zone, frames);
  const area = (f: ZoneFrame): number => f.width * f.height;
  const inside = box
    ? sheet.zones.filter((z) => {
        const f = z.id === zoneId ? undefined : frameOf(z, frames);
        return !!f && f.x >= box.x && f.y >= box.y && f.x + f.width <= box.x + box.width && f.y + f.height <= box.y + box.height && area(f) < area(box);
      })
    : [];
  const topics = new Set<string>();
  for (const z of [zone, ...inside]) for (const id of (z.extra.items as string[] | undefined) ?? []) if (isFloating(sheet, id)) topics.add(id);
  return { topics: [...topics], zones: inside.map((z) => z.id) };
}

/**
 * XMind draws the free items of a sheet (zones and floating topics) by `arrangeableLayerOrder`, bottom first; its files
 * list the central topic first. A zone that is not in it is not drawn the way it should be (XMind 27 hid zones that lay
 * inside other zones), so a zone is put on top of the list, and taken out of it again when it goes.
 */
function addToLayers(sheet: Sheet, zoneId: string): void {
  const order = sheet.extra.arrangeableLayerOrder as string[] | undefined;
  sheet.extra.arrangeableLayerOrder = [...(Array.isArray(order) ? order : [sheet.rootTopic.id, ...sheet.zones.filter((z) => z.id !== zoneId).map((z) => z.id)]), zoneId];
}

/** Adds a zone with this frame around `items` (floating topics; zones inside it are found by where they lie). */
export function addZone(sheetId: string, opts: { title?: string; frame: ZoneFrame; items?: readonly string[] }): WithId<'zoneId'> {
  const id = newId();
  const cmd = zonesEdit('Add zone', sheetId, (sheet) => {
    const f = opts.frame;
    const extra: Record<string, unknown> = {};
    if (opts.title) extra.title = opts.title;
    extra.position = { x: round(f.x), y: round(f.y) };
    extra.size = { width: Math.max(40, round(f.width)), height: Math.max(40, round(f.height)) };
    extra.items = (opts.items ?? []).filter((i) => isFloating(sheet, i));
    sheet.zones.push({ id, extra });
    addToLayers(sheet, id);
  });
  return withId(cmd, 'zoneId', id);
}

/** Moves a zone and everything inside it (floating topics, and the zones that lie inside it) by the same step. */
export function moveZone(sheetId: string, zoneId: string, dx: number, dy: number, frames?: ReadonlyMap<string, ZoneFrame>): SheetCommand {
  return zonesEdit('Move zone', sheetId, (sheet) => {
    const { topics, zones } = zoneMembers(sheet, zoneId, frames);
    for (const id of [zoneId, ...zones]) {
      const z = getZone(sheet, id);
      const p = (z.extra.position as { x: number; y: number } | undefined) ?? { x: 0, y: 0 };
      z.extra.position = { x: round(p.x + dx), y: round(p.y + dy) };
    }
    for (const id of topics) {
      const t = findTopic(sheet, id);
      if (t?.position) t.position = { x: round(t.position.x + dx), y: round(t.position.y + dy) };
    }
  });
}

/** Sets the title of a zone; an empty title removes it. */
export function renameZone(sheetId: string, zoneId: string, title: string): SheetCommand {
  return zonesEdit('Rename zone', sheetId, (sheet) => {
    const z = getZone(sheet, zoneId);
    if (title) z.extra.title = title;
    else delete z.extra.title;
  });
}

/** Removes a zone, not what is inside it. */
export function removeZone(sheetId: string, zoneId: string): SheetCommand {
  return zonesEdit('Remove zone', sheetId, (sheet) => {
    getZone(sheet, zoneId);
    sheet.zones = sheet.zones.filter((z) => z.id !== zoneId);
    const order = sheet.extra.arrangeableLayerOrder as string[] | undefined;
    if (Array.isArray(order)) sheet.extra.arrangeableLayerOrder = order.filter((i) => i !== zoneId);
  });
}

/**
 * Sets the size of a zone. `origin` is its top left corner as drawn, when that is not the stored one (a zone that fits its
 * content is drawn from its topics). A zone that was resized by hand no longer fits its content.
 */
export function resizeZone(sheetId: string, zoneId: string, width: number, height: number, origin?: { x: number; y: number }): SheetCommand {
  return zonesEdit('Resize zone', sheetId, (sheet) => {
    const z = getZone(sheet, zoneId);
    z.extra.size = { width: Math.max(40, round(width)), height: Math.max(40, round(height)) };
    if (origin) z.extra.position = { x: round(origin.x), y: round(origin.y) };
    delete z.extra.autoFitContent;
  });
}

/** Folds or unfolds a zone: a folded zone shows only its title bar, and what is inside is hidden. */
export function setZoneFolded(sheetId: string, zoneId: string, folded: boolean): SheetCommand {
  return zonesEdit(folded ? 'Fold zone' : 'Unfold zone', sheetId, (sheet) => {
    const z = getZone(sheet, zoneId);
    if (folded) z.extra.folded = true;
    else delete z.extra.folded;
  });
}

/**
 * Puts floating topics into the zone they lie in (by their centre) and takes them out of the zones they have left: a topic
 * goes into the smallest zone round it and into no other (XMind: a topic belongs to one zone). Folded zones are left
 * alone: what is in them is hidden. `frames` gives the frames as drawn, for zones that fit their content.
 */
export function adoptInZones(sheetId: string, topicIds: readonly string[], frames: ReadonlyMap<string, ZoneFrame> = new Map()): SheetCommand {
  return zonesEdit('Update zones', sheetId, (sheet) => {
    const box = new Map<string, ZoneFrame>();
    for (const z of sheet.zones) {
      const f = frameOf(z, frames);
      if (f) box.set(z.id, f);
    }
    for (const id of topicIds) {
      const p = sheet.rootTopic.children.detached.find((x) => x.id === id)?.position;
      if (!p) continue;
      const holds = (zid: string): boolean => {
        const b = box.get(zid);
        return !!b && p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height;
      };
      const area = (zid: string): number => box.get(zid)!.width * box.get(zid)!.height;
      const inner = sheet.zones.filter((z) => z.extra.folded !== true && holds(z.id)).sort((a, b) => area(a.id) - area(b.id))[0];
      for (const z of sheet.zones) {
        const items = z.extra.items as string[] | undefined;
        // a zone without a frame is left alone: it cannot say where its topics are
        if (items?.includes(id) && z !== inner && z.extra.folded !== true && box.has(z.id)) z.extra.items = items.filter((i) => i !== id);
      }
      if (inner && !((inner.extra.items as string[] | undefined) ?? []).includes(id)) inner.extra.items = [...((inner.extra.items as string[] | undefined) ?? []), id];
    }
  });
}
