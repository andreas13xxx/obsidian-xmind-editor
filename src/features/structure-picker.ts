import { t } from '../i18n';
import { isHiddenStructure, pickerStructure, variantName } from '../i18n/structures';
import type { StringKey } from '../i18n';
import { openPopover, reposition } from './dom';
import { glyphIcon, structureGlyph } from './sidebar-glyphs';

export interface StructureInfo {
  id: string;
  label: string;
}

/** The kinds of structure XMind offers; the structures of a kind are its variants (right/left, clockwise, ...). */
const TYPES: ReadonlyArray<{ key: string; label: StringKey; match: (id: string) => boolean }> = [
  { key: 'logic', label: 'structure.type.logic', match: (id) => id.includes('.logic') },
  { key: 'brace', label: 'structure.type.brace', match: (id) => id.includes('.brace.') },
  { key: 'org', label: 'structure.type.org', match: (id) => id.includes('.org-chart.') },
  { key: 'tree', label: 'structure.type.tree', match: (id) => id.includes('.tree.') },
  { key: 'timeline', label: 'structure.type.timeline', match: (id) => id.includes('.timeline.') && !id.endsWith('.horizontal.up') && !id.endsWith('.horizontal.down') },
  { key: 'fishbone', label: 'structure.type.fishbone', match: (id) => id.includes('.fishbone.') },
  { key: 'treetable', label: 'structure.type.treetable', match: (id) => id.includes('.treetable') },
  { key: 'matrix', label: 'structure.type.matrix', match: (id) => id.endsWith('.spreadsheet') },
  { key: 'grid', label: 'structure.type.grid', match: (id) => id.includes('.grid') },
  // everything else is a map (and the ids XMind 27 draws as a map)
  { key: 'map', label: 'structure.type.map', match: () => true },
];
/** XMind's order of the list. */
const ORDER = ['map', 'logic', 'brace', 'org', 'tree', 'timeline', 'fishbone', 'treetable', 'matrix', 'grid'];

export const structureTypeOf = (id: string): string => (TYPES.find((x) => x.match(id)) ?? TYPES[TYPES.length - 1]!).key;

/** The structures grouped by kind, in the order of XMind's list. */
export function structureGroups(structures: ReadonlyArray<StructureInfo>): Array<{ key: string; label: StringKey; items: StructureInfo[] }> {
  return ORDER.map((key) => {
    const type = TYPES.find((x) => x.key === key)!;
    const items = structures.filter((s) => structureTypeOf(s.id) === key && !isHiddenStructure(s.id));
    return { key, label: type.label, items };
  }).filter((g) => g.items.length > 0);
}

export function structurePickOption(id: string): { glyph: ReturnType<typeof structureGlyph>['glyph']; flip: boolean; flipY: boolean } {
  const g = structureGlyph(id);
  return { glyph: g.glyph, flip: g.flipX, flipY: g.flipY };
}

type Group = ReturnType<typeof structureGroups>[number];

/** An entry that clears the own structure, so the topic follows its parent again. */
export interface InheritEntry {
  /** Structure the topic would be drawn with when it inherits: its glyph shows on the entry. */
  id: string;
  text: string;
  active: boolean;
  onPick: () => void;
}

/** Where a popover sits: an element, or a point (context menu). A point gets a 1px anchor that lives only while the popover is placed. */
export type PickerAnchor = HTMLElement | { x: number; y: number; doc: Document };

const isPoint = (a: PickerAnchor): a is { x: number; y: number; doc: Document } => 'doc' in a && !('nodeType' in a);

function withAnchor(a: PickerAnchor, open: (el: HTMLElement) => void): void {
  // not `instanceof HTMLElement`: an element of a popout window belongs to another window and fails that test
  if (!isPoint(a)) {
    open(a);
    return;
  }
  const tmp = a.doc.body.createDiv();
  tmp.style.cssText = `position:fixed;left:${a.x}px;top:${a.y}px;width:1px;height:1px;`;
  try {
    open(tmp);
  } finally {
    tmp.remove();
  }
}

export interface StructurePickerOptions {
  anchor: PickerAnchor;
  inherit?: InheritEntry;
  structures: ReadonlyArray<StructureInfo>;
  /** The structure the topic is drawn with. */
  current: string;
  onPick: (id: string) => void;
}

function item(parent: HTMLElement, id: string, text: string, active: boolean, onClick: () => void, chevron = false): void {
  const b = parent.createEl('button', { cls: 'mw-struct-item', attr: { type: 'button', 'aria-pressed': String(active), title: text } });
  b.toggleClass('is-active', active);
  const g = structurePickOption(id);
  glyphIcon(b, g.glyph, g.flip, g.flipY);
  b.createSpan({ cls: 'mw-struct-text', text });
  if (chevron) b.createSpan({ cls: 'mw-struct-more', text: '›' });
  b.addEventListener('click', onClick);
}

/** The first step: the kinds of structure, in XMind's order. */
export function openTypeList(anchor: HTMLElement, groups: ReadonlyArray<Group>, currentKey: string, onPick: (group: Group) => void, chevron = false, inherit?: InheritEntry): void {
  const { el, close } = openPopover(anchor, 'mw-struct-menu');
  if (inherit) {
    item(el, inherit.id, inherit.text, inherit.active, () => {
      close();
      inherit.onPick();
    });
  }
  for (const g of groups) {
    item(el, g.items[0]!.id, t(g.label), g.key === currentKey, () => {
      close();
      onPick(g);
    }, chevron && g.items.length > 1);
  }
  reposition(el, anchor);
}

/** The second step: the variants of one kind (right/left, clockwise, upwards, ...). */
export function openVariantList(anchor: HTMLElement, group: Group, currentId: string, onPick: (id: string) => void): void {
  const { el, close } = openPopover(anchor, 'mw-struct-menu');
  for (const s of group.items) {
    item(el, s.id, variantName(s.id, s.label), s.id === pickerStructure(currentId), () => {
      close();
      onPick(s.id);
    });
  }
  reposition(el, anchor);
}

/** Both steps one after the other; a kind with one variant is applied at once. */
export function openStructurePicker(o: StructurePickerOptions): void {
  const groups = structureGroups(o.structures);
  withAnchor(o.anchor, (anchor) =>
    openTypeList(
      anchor,
      groups,
      o.inherit?.active ? '' : structureTypeOf(o.current),
      (g) => {
        if (g.items.length === 1) o.onPick(g.items[0]!.id);
        // the second list opens later, on its own anchor: the one of the first list is gone by then
        else withAnchor(o.anchor, (a2) => openVariantList(a2, g, pickerStructure(o.current), o.onPick));
      },
      true,
      o.inherit,
    ),
  );
}
