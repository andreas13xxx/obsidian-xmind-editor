import type { Sheet, Zone } from '../model/types';
import { zoneMembers } from '../model/ops/zones';
import type { ZoneFrame } from '../model/ops/zones';
import type { PlacedTopic, PlacedZone, Rect } from './types';

/** Height of the title bar above a zone's frame. */
export const ZONE_TITLE_HEIGHT = 40;
/** Space between the title bar and the frame. */
export const ZONE_TITLE_GAP = 8;

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** Frame of a zone as its file stores it: `position` (top left) and `size`, in the coordinates of the floating topics. */
export function zoneRect(z: Zone): Rect | undefined {
  const pos = z.extra.position as { x?: unknown; y?: unknown } | undefined;
  const size = z.extra.size as { width?: unknown; height?: unknown } | undefined;
  const x = num(pos?.x);
  const y = num(pos?.y);
  const width = num(size?.width);
  const height = num(size?.height);
  if (x === undefined || y === undefined || width === undefined || height === undefined || width <= 0 || height <= 0) return undefined;
  return { x, y, width, height };
}

/** Space between the topics of a zone that fits its content and its frame (the same as a new zone gets round its topics). */
export const ZONE_FIT_PAD = 40;

/**
 * The zones of a sheet that have a frame. A folded zone keeps only its title bar. A zone with `autoFitContent` takes the
 * size of its topics (with everything that hangs on them), so it grows and shrinks with them, as in XMind 27; one without
 * visible topics keeps the frame of the file.
 */
export function placeZones(sheet: Sheet, topics: ReadonlyMap<string, PlacedTopic> = new Map()): PlacedZone[] {
  const out: PlacedZone[] = [];
  for (const z of sheet.zones) {
    const rect = zoneRect(z);
    if (!rect) continue;
    const style = (z.extra.style as { properties?: Record<string, unknown> } | undefined)?.properties ?? {};
    out.push({ id: z.id, rect, title: typeof z.extra.title === 'string' ? z.extra.title : '', style, folded: z.extra.folded === true });
  }
  const children = new Map<string, string[]>();
  for (const [id, t] of topics) if (t.parentId) children.set(t.parentId, [...(children.get(t.parentId) ?? []), id]);
  const subtree = (id: string): Rect[] => {
    const t = topics.get(id);
    return t ? [t.rect, ...(children.get(id) ?? []).flatMap(subtree)] : [];
  };
  for (const z of out) {
    const src = sheet.zones.find((x) => x.id === z.id)!;
    if (src.extra.autoFitContent !== true || z.folded) continue;
    const rects = ((src.extra.items as string[] | undefined) ?? []).filter((id) => sheet.rootTopic.children.detached.some((t) => t.id === id)).flatMap(subtree);
    if (!rects.length) continue;
    const x1 = Math.min(...rects.map((r) => r.x));
    const y1 = Math.min(...rects.map((r) => r.y));
    const x2 = Math.max(...rects.map((r) => r.x + r.width));
    const y2 = Math.max(...rects.map((r) => r.y + r.height));
    z.rect = { x: x1 - ZONE_FIT_PAD, y: y1 - ZONE_FIT_PAD, width: x2 - x1 + 2 * ZONE_FIT_PAD, height: y2 - y1 + 2 * ZONE_FIT_PAD };
  }
  return out;
}

/** What a folded zone hides: the floating topics and the zones inside it (and inside those). */
export function hiddenByZones(sheet: Sheet, frames?: ReadonlyMap<string, ZoneFrame>): { topics: Set<string>; zones: Set<string> } {
  const topics = new Set<string>();
  const zones = new Set<string>();
  for (const z of sheet.zones) {
    if (z.extra.folded !== true) continue;
    const m = zoneMembers(sheet, z.id, frames);
    m.topics.forEach((t) => topics.add(t));
    m.zones.forEach((x) => zones.add(x));
  }
  return { topics, zones };
}
