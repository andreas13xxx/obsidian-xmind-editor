import type { Sheet, Topic } from './types';

export interface LegendEntry {
  markerId: string;
  name: string;
}

export interface Legend {
  /** Top-left corner relative to the center of the root topic; undefined when the file stores none (the layout picks a spot). */
  position: { x: number; y: number } | undefined;
  entries: LegendEntry[];
}

/** Order of the markers in XMind's marker panel; the legend lists its markers in this order (close to what XMind shows). */
const MARKER_ORDER: readonly string[] = [
  'tag-red', 'tag-orange', 'tag-yellow', 'tag-green', 'tag-blue', 'tag-dark-purple', 'tag-grey',
  'tag-dark-blue', 'priority-1', 'priority-2', 'priority-3', 'priority-4', 'priority-5', 'priority-6',
  'priority-7', 'priority-8', 'priority-9', 'smiley-laugh', 'smiley-smile', 'smiley-cry', 'smiley-surprise',
  'smiley-boring', 'smiley-angry', 'smiley-embarrass', 'smiley-think', 'smiley-love', 'smiley-sad',
  'smiley-cry-laugh', 'smiley-adore', 'smiley-devil', 'smiley-upset', 'task-start', 'task-oct', 'task-quarter',
  'task-3oct', 'task-half', 'task-5oct', 'task-3quar', 'task-7oct', 'task-done', 'task-pause', 'flag-red',
  'flag-orange', 'flag-yellow', 'flag-green', 'flag-blue', 'flag-purple', 'flag-gray', 'flag-dark-blue',
  'flag-dark-green', 'flag-dark-gray', 'star-red', 'star-orange', 'star-yellow', 'star-green', 'star-blue',
  'star-purple', 'star-gray', 'star-dark-blue', 'star-dark-green', 'star-dark-gray', 'people-red',
  'people-orange', 'people-yellow', 'people-green', 'people-blue', 'people-purple', 'people-gray',
  'people-dark-blue', 'people-dark-green', 'people-dark-gray', 'arrow-left', 'arrow-right', 'arrow-up',
  'arrow-down', 'arrow-left-right', 'arrow-up-down', 'arrow-refresh', 'arrow-up-right', 'arrow-down-right',
  'arrow-down-left', 'arrow-up-left', 'c_symbol_quote', 'c_symbol_apostrophe', 'symbol-question',
  'symbol-attention', 'symbol-pause', 'symbol-wrong', 'symbol-about', 'symbol-plus', 'symbol-minus',
  'symbol-divide', 'symbol-equality', 'symbol-right', 'symbol-code', 'symbol-not-equality',
  'c_symbol_broken_heart', 'c_symbol_contact', 'symbol-no-entry', 'symbol-notice', 'symbol-rss',
  'symbol_forward', 'symbol-share', 'symbol-comment', 'celebration-ribbon', 'celebration-clap',
  'celebration-100', 'celebration-birthday', 'celebration-king', 'celebration-cheers', 'celebration-boom',
  'celebration-kiss', 'celebration-five', 'c_symbol_heart', 'c_symbol_like', 'c_symbol_dislike', 'symbol-pin',
  'symbol-idea', 'symbol-lightning', 'c_symbol_hourglass', 'c_symbol_telephone', 'c_symbol_pen',
  'c_symbol_music', 'symbol-entertainment', 'symbol-100', 'c_symbol_flight', 'symbol-run', 'symbol-exclam',
  'symbol-info', 'c_simbol-plus', 'c_simbol-minus', 'c_simbol-question', 'c_simbol-info', 'c_simbol-wrong',
  'c_simbol-right', 'c_simbol-pause', 'c_symbol_drink', 'c_symbol_line_graph', 'c_symbol_medals',
  'c_symbol_thermometer', 'c_symbol_money', 'c_symbol_bar_chart', 'c_simbol-exclam', 'c_symbol_pie_chart',
  'c_symbol_shopping_cart', 'c_symbol_exercise', 'c_symbol_trophy', 'symbol-unlock', 'c_symbol_lock',
  'symbol-diamond', 'month-jan', 'month-feb', 'month-mar', 'month-apr', 'month-may', 'month-jun', 'month-jul',
  'month-aug', 'month-sep', 'month-oct', 'month-nov', 'month-dec', 'week-sun', 'week-mon', 'week-tue',
  'week-wed', 'week-thu', 'week-fri', 'week-sat', 'half-star-green', 'half-star-red', 'half-star-yellow',
  'half-star-purple', 'half-star-blue', 'half-star-gray', 'other-calendar', 'other-email', 'other-phone',
  'other-phone2', 'other-fax', 'other-people', 'other-people2', 'other-clock', 'other-coffee-cup',
  'other-question', 'other-exclam', 'other-lightbulb', 'other-businesscard', 'other-social', 'other-chat',
  'other-note', 'other-lock', 'other-unlock', 'other-yes', 'other-no', 'other-bomb', 'symbol-image',
];

const COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'gray', 'dark-blue', 'dark-green'];

/** Name shown when the legend does not carry one for the marker (XMind uses its own names, these are close). */
export function defaultMarkerName(id: string): string {
  const prio = /^priority-(\d+)$/.exec(id);
  if (prio) return `Priority ${prio[1]}`;
  if (id === 'star-red') return 'Important';
  const color = COLORS.find((c) => id.endsWith(`-${c}`));
  const base = color ? id.slice(0, id.length - color.length - 1) : id;
  const words = [color, base].filter(Boolean).map((w) => (w as string).replace(/[-_]/g, ' '));
  const s = words.join(' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * The legend of a sheet (`legend` in content.json): visible only when `visibility` is "visible". It lists every marker
 * used on the sheet, named by `legend.markers[id].name` or a default name.
 */
export function legendOf(sheet: Sheet): Legend | undefined {
  const raw = sheet.extra['legend'] as { visibility?: string; position?: { x?: number; y?: number }; markers?: Record<string, { name?: string }> } | undefined;
  if (!raw || raw.visibility !== 'visible') return undefined;
  const seen = new Set<string>();
  const entries: LegendEntry[] = [];
  const walk = (t: Topic): void => {
    for (const m of t.markers) {
      if (seen.has(m.markerId)) continue;
      seen.add(m.markerId);
      entries.push({ markerId: m.markerId, name: raw.markers?.[m.markerId]?.name ?? defaultMarkerName(m.markerId) });
    }
    for (const group of [t.children.attached, t.children.detached, t.children.callout, t.children.summary, ...Object.values(t.children.other)]) for (const k of group) walk(k);
  };
  walk(sheet.rootTopic);
  if (!entries.length) return undefined;
  const rank = (id: string): number => {
    const i = MARKER_ORDER.indexOf(id);
    return i < 0 ? MARKER_ORDER.length : i;
  };
  entries.sort((a, b) => rank(a.markerId) - rank(b.markerId));
    const p = raw.position;
  return { position: typeof p?.x === 'number' && typeof p.y === 'number' ? { x: p.x, y: p.y } : undefined, entries };
}

export const LEGEND_WIDTH = 200;
export const LEGEND_ROW = 24;
export const LEGEND_HEAD = 34;

export function legendHeight(l: Legend): number {
  return LEGEND_HEAD + l.entries.length * LEGEND_ROW + 8;
}
