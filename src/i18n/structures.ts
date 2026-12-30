import { getLang } from './index';

/** German names of the structures (the English ones come with the layout engines). */
const DE: Record<string, string> = {
  'org.xmind.ui.map.unbalanced': 'Mindmap (unausgewogen)',
  'org.xmind.ui.map': 'Mindmap',
  'org.xmind.ui.map.clockwise': 'Mindmap (im Uhrzeigersinn)',
  'org.xmind.ui.map.anticlockwise': 'Mindmap (gegen den Uhrzeigersinn)',
  'org.xmind.ui.map.floating': 'Mindmap (frei)',
  'org.xmind.ui.map.floating.clockwise': 'Mindmap (frei, im Uhrzeigersinn)',
  'org.xmind.ui.map.floating.anticlockwise': 'Mindmap (frei, gegen den Uhrzeigersinn)',
  'org.xmind.ui.map.unbalanced.symmetric': 'Mindmap (symmetrisch)',
  'org.xmind.ui.logic-chart.right': 'Logikdiagramm (rechts, XMind 27)',
  'org.xmind.ui.logic-chart.left': 'Logikdiagramm (links, XMind 27)',
  'org.xmind.ui.logic.right': 'Logikdiagramm (rechts)',
  'org.xmind.ui.logic.left': 'Logikdiagramm (links)',
  'org.xmind.ui.org-chart.down': 'Organigramm (nach unten)',
  'org.xmind.ui.org-chart.up': 'Organigramm (nach oben)',
  'org.xmind.ui.tree.right': 'Baumdiagramm (rechts)',
  'org.xmind.ui.tree.left': 'Baumdiagramm (links)',
  'org.xmind.ui.tree.right.btt': 'Baumdiagramm (rechts, aufwärts)',
  'org.xmind.ui.tree.left.btt': 'Baumdiagramm (links, aufwärts)',
  'org.xmind.ui.tree.branch-aligned.right': 'Baumdiagramm (am Ast ausgerichtet, rechts)',
  'org.xmind.ui.tree.branch-aligned.left': 'Baumdiagramm (am Ast ausgerichtet, links)',
  'org.xmind.ui.tree.branch-aligned.right.btt': 'Baumdiagramm (am Ast ausgerichtet, rechts, aufwärts)',
  'org.xmind.ui.tree.branch-aligned.left.btt': 'Baumdiagramm (am Ast ausgerichtet, links, aufwärts)',
  'org.xmind.ui.brace.right': 'Brace Map (rechts)',
  'org.xmind.ui.brace.left': 'Brace Map (links)',
  'org.xmind.ui.fishbone.rightHeaded': 'Fischgräte (Kopf rechts)',
  'org.xmind.ui.fishbone.leftHeaded': 'Fischgräte (Kopf links)',
  'org.xmind.ui.timeline.sided.horizontal': 'Zeitleiste (waagerecht)',
  'org.xmind.ui.timeline.horizontal': 'Zeitleiste (waagerecht, Stationen auf der Achse)',
  'org.xmind.ui.timeline.vertical': 'Zeitleiste (senkrecht, freie Stationen)',
  'org.xmind.ui.timeline.vertical.btt': 'Zeitleiste (senkrecht, aufwärts)',
  'org.xmind.ui.timeline.horizontal.rtl': 'Zeitleiste (waagerecht, von rechts nach links)',
  'org.xmind.ui.timeline.sided.horizontal.rtl': 'Zeitleiste (beidseitig, von rechts nach links)',
  'org.xmind.ui.timeline.through.vertical.btt': 'Zeitleiste (senkrecht, durchgehend, aufwärts)',
  'org.xmind.ui.timeline.through.symmetric.vertical': 'Zeitleiste (senkrecht, symmetrisch)',
  'org.xmind.ui.timeline.through.symmetric.vertical.btt': 'Zeitleiste (senkrecht, symmetrisch, aufwärts)',
  'org.xmind.ui.timeline.horizontal.up': 'Mindmap (wie timeline.horizontal.up)',
  'org.xmind.ui.timeline.horizontal.down': 'Mindmap (wie timeline.horizontal.down)',
  'org.xmind.ui.timeline.through.vertical': 'Zeitleiste (senkrecht, durchgehend)',
  'org.xmind.ui.spreadsheet': 'Matrix',
  'org.xmind.ui.treetable': 'Baumtabelle (Titel links)',
  'org.xmind.ui.treetable.toptitle': 'Baumtabelle (Titel oben)',
  'org.xmind.ui.treetable.righttitle': 'Baumtabelle (Titel rechts)',
  'org.xmind.ui.treetable.bottomtitle': 'Baumtabelle (Titel unten)',
  'org.xmind.ui.grid': 'Grid',
  'org.xmind.ui.grid.brainstorming.root': 'Grid (Brainstorming)',
};

/** The name of a structure in the language of the interface; `english` is the name the engines give it. */
export function structureName(id: string, english: string): string {
  return getLang() === 'de' ? (DE[id] ?? english) : english;
}

/**
 * Structures XMind 27 draws exactly like another one (see the notes in layout/engines.ts), or that only older files use.
 * They still open and draw; the picker offers the structure they equal instead.
 */
const SAME_AS: Record<string, string> = {
  'org.xmind.ui.map': 'org.xmind.ui.map.clockwise',
  'org.xmind.ui.map.anticlockwise': 'org.xmind.ui.map.clockwise',
  'org.xmind.ui.map.floating': 'org.xmind.ui.map.clockwise',
  'org.xmind.ui.map.floating.clockwise': 'org.xmind.ui.map.clockwise',
  'org.xmind.ui.map.floating.anticlockwise': 'org.xmind.ui.map.clockwise',
  'org.xmind.ui.map.unbalanced.symmetric': 'org.xmind.ui.map.clockwise',
  'org.xmind.ui.timeline.horizontal.up': 'org.xmind.ui.map.unbalanced',
  'org.xmind.ui.timeline.horizontal.down': 'org.xmind.ui.map.unbalanced',
  'org.xmind.ui.logic.right': 'org.xmind.ui.logic-chart.right',
  'org.xmind.ui.logic.left': 'org.xmind.ui.logic-chart.left',
};

/** The structure the picker shows for an id: itself, or the one it is drawn like. */
export const pickerStructure = (id: string): string => SAME_AS[id] ?? id;

/** True for a structure the picker does not list. */
export const isHiddenStructure = (id: string): boolean => id in SAME_AS;

/** Name of a variant inside its kind: the kind is shown above it, so it is not repeated. */
const VARIANT: Record<string, [string, string]> = {
  'org.xmind.ui.map.unbalanced': ['Unbalanced', 'Unausgewogen'],
  'org.xmind.ui.map.clockwise': ['Balanced', 'Ausgewogen'],
  'org.xmind.ui.logic-chart.right': ['Right', 'Rechts'],
  'org.xmind.ui.logic-chart.left': ['Left', 'Links'],
  'org.xmind.ui.brace.right': ['Right', 'Rechts'],
  'org.xmind.ui.brace.left': ['Left', 'Links'],
  'org.xmind.ui.org-chart.down': ['Down', 'Nach unten'],
  'org.xmind.ui.org-chart.up': ['Up', 'Nach oben'],
  'org.xmind.ui.tree.right': ['Right', 'Rechts'],
  'org.xmind.ui.tree.left': ['Left', 'Links'],
  'org.xmind.ui.tree.right.btt': ['Right, upwards', 'Rechts, aufwärts'],
  'org.xmind.ui.tree.left.btt': ['Left, upwards', 'Links, aufwärts'],
  'org.xmind.ui.tree.branch-aligned.right': ['Branch aligned, right', 'Am Ast ausgerichtet, rechts'],
  'org.xmind.ui.tree.branch-aligned.left': ['Branch aligned, left', 'Am Ast ausgerichtet, links'],
  'org.xmind.ui.tree.branch-aligned.right.btt': ['Branch aligned, right, upwards', 'Am Ast ausgerichtet, rechts, aufwärts'],
  'org.xmind.ui.tree.branch-aligned.left.btt': ['Branch aligned, left, upwards', 'Am Ast ausgerichtet, links, aufwärts'],
  'org.xmind.ui.fishbone.rightHeaded': ['Head right', 'Kopf rechts'],
  'org.xmind.ui.fishbone.leftHeaded': ['Head left', 'Kopf links'],
  'org.xmind.ui.timeline.sided.horizontal': ['Horizontal, alternating sides', 'Waagerecht, wechselnde Seiten'],
  'org.xmind.ui.timeline.sided.horizontal.rtl': ['Horizontal, alternating sides, right to left', 'Waagerecht, wechselnde Seiten, von rechts nach links'],
  'org.xmind.ui.timeline.horizontal': ['Horizontal, on the axis', 'Waagerecht, auf der Achse'],
  'org.xmind.ui.timeline.horizontal.rtl': ['Horizontal, on the axis, right to left', 'Waagerecht, auf der Achse, von rechts nach links'],
  'org.xmind.ui.timeline.through.vertical': ['Vertical', 'Senkrecht'],
  'org.xmind.ui.timeline.through.vertical.btt': ['Vertical, upwards', 'Senkrecht, aufwärts'],
  'org.xmind.ui.timeline.through.symmetric.vertical': ['Vertical, symmetric', 'Senkrecht, symmetrisch'],
  'org.xmind.ui.timeline.through.symmetric.vertical.btt': ['Vertical, symmetric, upwards', 'Senkrecht, symmetrisch, aufwärts'],
  'org.xmind.ui.timeline.vertical': ['Vertical, free stages', 'Senkrecht, freie Stationen'],
  'org.xmind.ui.timeline.vertical.btt': ['Vertical, free stages, upwards', 'Senkrecht, freie Stationen, aufwärts'],
  'org.xmind.ui.treetable': ['Title left', 'Titel links'],
  'org.xmind.ui.treetable.toptitle': ['Title top', 'Titel oben'],
  'org.xmind.ui.treetable.righttitle': ['Title right', 'Titel rechts'],
  'org.xmind.ui.treetable.bottomtitle': ['Title bottom', 'Titel unten'],
  'org.xmind.ui.spreadsheet': ['Matrix', 'Matrix'],
  'org.xmind.ui.grid': ['Grid', 'Grid'],
  'org.xmind.ui.grid.brainstorming.root': ['Brainstorming', 'Brainstorming'],
};

/** Short name of a variant for the list under its kind (falls back to the full name). */
export function variantName(id: string, english: string): string {
  const v = VARIANT[pickerStructure(id)];
  if (!v) return structureName(id, english);
  return getLang() === 'de' ? v[1] : v[0];
}

export const VARIANT_IDS: readonly string[] = Object.keys(VARIANT);
