import type { Size, TopicRole } from '../layout/types';
import type { StyleProps, Topic } from '../model/types';
import { type ResolvedStyle, applyTextTransform, isSet, normColor, pick, toPx } from './style';
import { SHAPE_SIZE } from './shapes';
import { localDay, plannedTaskOf } from '../model/task';
import { getLang } from '../i18n';

/** Measures text width in px for a CSS font shorthand. Same instance for layout and drawing. */
export type TextWidthFn = (text: string, font: string) => number;

export const ICON = 18;
const GAP = 5;
const LINE_HEIGHT = 1.3;
/**
 * Widest a title may get before it wraps, per role. assumption: XMind's own value is not documented;
 * these are chosen so the sample thumbnails wrap alike (sub title "Besuche der kurzgelisteten
 * Veranstaltungsorte" ~320px stays on one line, the central "Planen Sie eine große
 * Technologiekonferenz" breaks after "große").
 */
export const DEFAULT_TEXT_WIDTH: Record<TopicRole, number> = { central: 300, main: 300, sub: 300, floating: 300, callout: 300, summary: 300 };
const PAD: Record<TopicRole, [number, number]> = { central: [24, 15], main: [16, 8], sub: [10, 5], floating: [8, 7], callout: [14, 8], summary: [12, 6] };
export const MAX_IMAGE = 240;
/** Longest edge of an image that sits beside the text (align left/right). */
const SIDE_IMAGE = 120;
export const DEFAULT_IMAGE: Size = { width: 120, height: 90 };

export interface Run {
  font: string;
  size: number;
  family: string;
  weight: string;
  fontStyle: string;
  decoration: string;
  color: string;
}

export interface Piece {
  run: Run;
  text: string;
  width: number;
}

export interface TextLine {
  pieces: Piece[];
  width: number;
  height: number;
  size: number;
}

export type IndicatorSpec = { kind: 'note' | 'link' | 'attachment' | 'topic-link' | 'audio'; title: string };

export interface ContentLayout {
  width: number;
  height: number;
  /** Image placed relative to the box top-left. */
  image?: { x: number; y: number; width: number; height: number; src: string };
  lines: Array<{ line: TextLine; x: number; y: number; anchor: 'start' | 'middle' | 'end' }>;
  markers: Array<{ x: number; y: number; size: number; id: string | undefined; progress?: number; checkbox?: { shape: 'circle' | 'square'; done: boolean }; priorityBadge?: number }>;
  /** Card of a planned task under the title (XMind 27): progress bar, dates and days, assignees. Relative to the content box. */
  task?: TaskCard;
  /** Numbering text ("1.") in front of the markers, vertically centred on the first title line. */
  numbering?: { text: string; x: number; y: number; font: string; size: number };
  indicators: Array<{ x: number; y: number; spec: IndicatorSpec }>;
  chips: Array<{ x: number; y: number; width: number; height: number; text: string; textX: number; textY: number; size: number }>;
  /** Pixel size of the folded-children badge anchor etc. is left to the renderer. */
  padding: [number, number];
  /** Height of the labels that hang below the box (XMind draws them outside of it); 0 without labels. */
  below: number;
}

export interface TaskCard {
  bar?: { x: number; y: number; width: number; progress: number; label: string; labelX: number };
  separatorY?: number;
  dates?: { x: number; y: number; text: string; pill: { x: number; y: number; width: number; height: number; text: string } };
  people: Array<{ x: number; y: number; width: number; height: number; text: string }>;
  size: number;
  /** Left and right edge of the card's rows. */
  left: number;
  right: number;
}

/** "1. Februar 2027" in the interface language, of a day from `localDay` (UTC midnight of the local date). */
function taskDate(ms: number): string {
  return new Date(ms).toLocaleDateString(getLang() === 'de' ? 'de-DE' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function taskDays(n: number): string {
  return getLang() === 'de' ? `${n} ${n === 1 ? 'Tag' : 'Tage'}` : `${n} ${n === 1 ? 'day' : 'days'}`;
}

export interface ContentInput {
  topic: Topic;
  role: TopicRole;
  style: ResolvedStyle;
  numbering?: string;
  /** Natural or declared size of the topic image (px). */
  imageSize?: Size;
  /** Labels that are not shown (spreadsheet cells carry their column name as a label). */
  hiddenLabels?: readonly string[];
  /** Wrap width when the layout asks for one (table cells); the topic's own width still wins. */
  textWidth?: number;
  /** Table title: the markers sit this far from the left edge and the text is centred without them. */
  markersAside?: number;
}

// a word may also break after a hyphen that is followed by a letter ("Standard-" / "Strukturen", XMind 27)
const TOKEN = /\n|[ \t]+|[\u2e80-\u9fff\u3040-\u30ff\uac00-\ud7af\uff00-\uffef]|[^\s\u2e80-\u9fff\u3040-\u30ff\uac00-\ud7af\uff00-\uffef]+?-(?=[^\s\-\u2e80-\u9fff\u3040-\u30ff\uac00-\ud7af\uff00-\uffef])|[^\s\u2e80-\u9fff\u3040-\u30ff\uac00-\ud7af\uff00-\uffef]+/g;

export function fontString(r: { fontStyle: string; weight: string; size: number; family: string }): string {
  return `${r.fontStyle} ${r.weight} ${+r.size.toFixed(2)}px ${r.family}`;
}

export function runFor(base: ResolvedStyle, span?: StyleProps): Run {
  const size = isSet(span?.['fo:font-size']) ? toPx(span?.['fo:font-size'], base.fontSize) : base.fontSize;
  const fam = pick([span], 'fo:font-family');
  const family = fam ? `${fam}, ${base.fontFamily}` : base.fontFamily;
  const w = pick([span], 'fo:font-weight');
  const weight = w ? (w === 'bold' ? '700' : w) : base.fontWeight;
  const fontStyle = pick([span], 'fo:font-style') === 'italic' ? 'italic' : pick([span], 'fo:font-style') === 'normal' ? 'normal' : base.fontStyle;
  const dec = pick([span], 'fo:text-decoration');
  const decoration = dec ?? base.textDecoration;
  const col = pick([span], 'fo:color');
  const r = { fontStyle, weight, size, family };
  return { font: fontString(r), size, family, weight, fontStyle, decoration, color: col ? normColor(col) : base.textColor };
}

/**
 * Task data of an XMind 8 file (extension `org.xmind.ui.taskInfo`: start-date, duration, assigned-to) as small chips
 * below the topic. XMind 27 shows no such data on the topic, so this is our own display.
 */
export function taskInfoChips(topic: Topic): string[] {
  const exts = topic.extra['extensions'];
  if (!Array.isArray(exts)) return [];
  const info = (exts as Array<{ provider?: string; content?: unknown }>).find((e) => e?.provider === 'org.xmind.ui.taskInfo');
  if (!info || !Array.isArray(info.content)) return [];
  const get = (name: string): string | undefined => {
    const f = (info.content as Array<{ name?: string; content?: unknown }>).find((c) => c?.name === name);
    return typeof f?.content === 'string' && f.content.trim() ? f.content.trim() : undefined;
  };
  const chips: string[] = [];
  const start = get('start-date');
  if (start) {
    const d = new Date(`${start.slice(0, 10)}T12:00:00`);
    chips.push(Number.isNaN(d.getTime()) ? start : d.toLocaleDateString());
  }
  const duration = get('duration');
  if (duration) chips.push(duration);
  const who = get('assigned-to');
  if (who) chips.push(who);
  return chips;
}

/** Wraps the runs into lines no wider than `maxWidth`. Breaks between words. An oversized word stays whole (the box grows), unless `cutLongWords`: topics with a fixed `customWidth` cut it at the edge, as XMind does. */
export function wrapRuns(runs: Array<{ run: Run; text: string }>, maxWidth: number, width: TextWidthFn, cutLongWords = false): TextLine[] {
  // a title made of spaces only is as wide as its spaces (XMind: a blank ellipse laid over a name)
  const all = runs.map((r) => r.text).join('');
  if (all.length > 0 && /^[ \t]+$/.test(all)) {
    const first = runs[0] as { run: Run; text: string };
    const w = width(all, first.run.font);
    return [{ pieces: [{ run: first.run, text: all, width: w }], width: w, height: first.run.size * LINE_HEIGHT, size: first.run.size }];
  }
  const lines: TextLine[] = [];
  let cur: TextLine = { pieces: [], width: 0, height: 0, size: 0 };
  const finish = (): void => {
    while (cur.pieces.length) {
      const last = cur.pieces[cur.pieces.length - 1] as Piece;
      const trimmed = last.text.replace(/\s+$/, '');
      if (trimmed === last.text) break;
      const w = trimmed ? width(trimmed, last.run.font) : 0;
      cur.width -= last.width - w;
      if (trimmed) {
        last.text = trimmed;
        last.width = w;
        break;
      }
      cur.pieces.pop();
    }
    if (!cur.pieces.length) cur.size = cur.size || 0;
    lines.push(cur);
    cur = { pieces: [], width: 0, height: 0, size: 0 };
  };
  const add = (run: Run, text: string, w: number): void => {
    const last = cur.pieces[cur.pieces.length - 1];
    if (last && last.run === run) {
      last.text += text;
      last.width += w;
    } else cur.pieces.push({ run, text, width: w });
    cur.width += w;
    cur.size = Math.max(cur.size, run.size);
  };
  let endedOnBreak = false;
  for (const { run, text } of runs) {
    cur.size = Math.max(cur.size, 0);
    if (text) endedOnBreak = text.endsWith('\n');
    for (const tok of text.match(TOKEN) ?? []) {
      if (tok === '\n') {
        if (!cur.pieces.length) cur.size = Math.max(cur.size, run.size);
        finish();
        continue;
      }
      const space = /^[ \t]+$/.test(tok);
      const w = width(tok, run.font);
      if (space) {
        if (cur.pieces.length) add(run, tok, w);
        continue;
      }
      if (cur.width + w > maxWidth && cur.pieces.length) finish();
      if (cutLongWords && w > maxWidth && maxWidth > 0) {
        // a word wider than a fixed topic width is cut at the edge, character by character (XMind: "AUFNAH" / "ME")
        let part = '';
        for (const ch of tok) {
          const next = part + ch;
          if (part && cur.width + width(next, run.font) > maxWidth) {
            add(run, part, width(part, run.font));
            finish();
            part = ch;
          } else part = next;
        }
        if (part) add(run, part, width(part, run.font));
        continue;
      }
      add(run, tok, w);
    }
  }
  // a title that ends with a line break keeps the empty last line (XMind: "\nEnglisch\n" sits in the middle of its cell)
  if (cur.pieces.length || lines.length === 0 || endedOnBreak) {
    if (!cur.pieces.length) cur.size = cur.size || (runs[0]?.run.size ?? 14);
    finish();
  }
  for (const l of lines) {
    if (!l.size) l.size = runs[0]?.run.size ?? 14;
    l.height = l.size * LINE_HEIGHT;
  }
  return lines;
}

export function indicatorsOf(topic: Topic): IndicatorSpec[] {
  const out: IndicatorSpec[] = [];
  const href = topic.href ?? '';
  if (href.startsWith('xap:')) out.push({ kind: 'attachment', title: href });
  else if (href.startsWith('xmind:#')) out.push({ kind: 'topic-link', title: href });
  else if (href) out.push({ kind: 'link', title: href });
  if (topic.notes && ((topic.notes.plain ?? '').trim() || (topic.notes.html ?? '').trim())) out.push({ kind: 'note', title: (topic.notes.plain ?? '').slice(0, 200) });
  // an audio note (XMind 27): extension `org.xmind.ui.audionotes` with the recording in `resources`
  const audio = (topic.extra.extensions as Array<{ provider?: unknown; resources?: unknown }> | undefined)?.find((e) => e?.provider === 'org.xmind.ui.audionotes');
  if (audio) out.push({ kind: 'audio', title: Array.isArray(audio.resources) ? String(audio.resources[0] ?? '') : '' });
  return out;
}

export function imageFit(natural: Size, declared?: { width?: number; height?: number }): Size {
  let w = declared?.width ?? natural.width;
  let h = declared?.height ?? natural.height;
  if (declared?.width && !declared.height) h = (declared.width * natural.height) / natural.width;
  if (declared?.height && !declared.width) w = (declared.height * natural.width) / natural.height;
  const k = Math.min(1, MAX_IMAGE / Math.max(w, h));
  return { width: Math.max(8, Math.round(w * k)), height: Math.max(8, Math.round(h * k)) };
}

export function titleRuns(topic: Topic, style: ResolvedStyle): Array<{ run: Run; text: string }> {
  const base = runFor(style);
  const t = (s: string): string => applyTextTransform(s, style.textTransform);
  const out: Array<{ run: Run; text: string }> = [];
  // XMind shows `title` when the rich text no longer says the same (Aufstehen.xmind: stale attributedTitle)
  const flat = (x: string): string => x.replace(/\s+/g, ' ').trim();
  const spansMatch = flat(topic.titleSpans?.map((x) => x.text).join('') ?? '') === flat(topic.title);
  if (topic.titleSpans?.length && spansMatch) for (const s of topic.titleSpans) out.push({ run: runFor(style, s.style), text: t(s.text) });
  else out.push({ run: base, text: t(topic.title) });
  return out;
}

/** Share of the tasks below `topic` that are done; undefined when no topic below it is a task. */
function subTaskProgress(topic: Topic): number | undefined {
  let total = 0;
  let done = 0;
  const visit = (t: Topic): void => {
    for (const c of t.children.attached) {
      if (c.task?.status !== undefined) {
        total += 1;
        if (c.task.status === 'done') done += 1;
      }
      visit(c);
    }
  };
  visit(topic);
  return total ? done / total : undefined;
}

/** The one place that decides how big a topic is and where its parts sit. Both measure and draw use it. */
export function layoutContent(input: ContentInput, width: TextWidthFn): ContentLayout {
  const { topic, role, style } = input;
  const [padX0, padY0] = PAD[role];
  // a circle with a thick border is that much bigger (Steps of Problem solving.xmind: 80px for the text of 42px)
  const thick = style.shape === 'circle' && style.borderWidth > 3 ? style.borderWidth : 0;
  const padX = padX0 + thick;
  const padY = padY0 + thick;
  // an image with align left/right sits beside the text instead of above it (Aufstehen.xmind); XMind keeps it small
  const sideAlign = topic.image?.align === 'left' || topic.image?.align === 'right' ? topic.image.align : undefined;
  let img = topic.image && input.imageSize ? input.imageSize : undefined;
  if (img && sideAlign) {
    const k = Math.min(1, SIDE_IMAGE / Math.max(img.width, img.height));
    img = { width: Math.round(img.width * k), height: Math.round(img.height * k) };
  }
  const sideW = img && sideAlign ? img.width + GAP * 2 : 0;
  // a fixed width is kept as declared (also when narrow); computed widths never go below 40px
  // a declared width is the width of the whole box, padding included (Organisation.xmind: "MARKETINGABTEILUNG" is cut at 213px)
  const declared = topic.customWidth !== undefined ? Math.max(1, topic.customWidth - padX * 2) : undefined;
  const maxText = Math.max(declared !== undefined && !sideAlign ? 1 : 40, (declared ?? input.textWidth ?? DEFAULT_TEXT_WIDTH[role]) - sideW);
  const lines = wrapRuns(titleRuns(topic, style), maxText, width, topic.customWidth !== undefined || role === 'central');
  const textW = sideAlign && declared !== undefined ? maxText : declared ?? Math.max(0, ...lines.map((l) => l.width));
  const textH = lines.reduce((s, l) => s + l.height, 0);

  const markerSpecs: ContentLayout['markers'] = topic.markers.map((m) => ({ x: 0, y: 0, size: ICON, id: m.markerId }));
  const planned = plannedTaskOf(topic);
  // XMind 27 tasks carry `status` ("todo" | "done"); older ones a numeric progress.
  const hasTaskMarker = topic.markers.some((m) => m.markerId.startsWith('task-'));
  if (!hasTaskMarker) {
    // a task that is done itself keeps its checked box; sub-tasks only decide for open ones (shortcut: not verified in XMind)
    const derived = topic.task?.status === 'todo' && topic.task.progress === undefined ? subTaskProgress(topic) : undefined;
    if (derived !== undefined) {
      // a task with sub-tasks shows how many of them are done (XMind 27: 1 of 2 done is a half circle)
      markerSpecs.unshift({ x: 0, y: 0, size: ICON, id: undefined, progress: derived });
    } else if (topic.task?.status !== undefined && topic.task.progress === undefined) {
      // Observed in XMind: a main (or central) topic without a box (underline shapes) gets a circle; boxed main topics
      // and all subtopics get a rounded square. shortcut: derived from these samples, not from XMind's own rule.
      const round = role !== 'sub' && (style.shape === 'underline' || style.shape === 'doubleUnderline');
      markerSpecs.unshift({ x: 0, y: 0, size: Math.round(style.fontSize * (role !== 'sub' ? 1.05 : 0.8)), id: undefined, checkbox: { shape: round ? 'circle' : 'square', done: topic.task.status === 'done' } });
    } else if (planned?.priority !== undefined) {
      // a planned task shows its priority as a "P2" badge (XMind 27)
      markerSpecs.unshift({ x: 0, y: 0, size: Math.round(style.fontSize * (role === 'central' ? 1.15 : 1.05)), id: undefined, priorityBadge: planned.priority });
    } else if (topic.task?.progress !== undefined && planned?.start === undefined) markerSpecs.unshift({ x: 0, y: 0, size: ICON, id: undefined, progress: topic.task.progress });
  }
  // a topic with its own task marker (tasks.xmind "Haupt 2 mit Marker") keeps it, and XMind 27 draws the "P2" badge after it
  if (hasTaskMarker && planned?.priority !== undefined) {
    markerSpecs.push({ x: 0, y: 0, size: Math.round(style.fontSize * (role === 'central' ? 1.15 : 1.05)), id: undefined, priorityBadge: planned.priority });
  }
  const inds = indicatorsOf(topic);
  const markersW = markerSpecs.length && input.markersAside === undefined ? markerSpecs.reduce((sum, m) => sum + m.size, 0) + (markerSpecs.length - 1) * 2 + GAP : 0;
  const indW = inds.length ? inds.length * ICON + (inds.length - 1) * 2 + GAP : 0;
  const baseRun = runFor(style);
  const numW = input.numbering ? width(input.numbering, baseRun.font) + GAP : 0;
  const rowW = numW + markersW + textW + indW;
  const rowH = Math.max(textH, ...markerSpecs.map((m) => m.size), inds.length ? ICON : 0);

  // labels
  const chipSize = Math.max(10, Math.round(style.fontSize * 0.65));
  const chipRows: Array<Array<{ text: string; w: number }>> = [];
  let chipsW = 0;
  const chipLimit = Math.max(rowW, 160);
  const chipFont = `normal 400 ${chipSize}px ${style.fontFamily}`;
  for (const label of [...taskInfoChips(topic), ...topic.labels.filter((l) => !input.hiddenLabels?.includes(l))]) {
    const w = width(label, chipFont) + 10;
    let row = chipRows[chipRows.length - 1];
    if (!row || row.reduce((s, c) => s + c.w + 4, -4) + 4 + w > chipLimit) {
      row = [];
      chipRows.push(row);
    }
    row.push({ text: label, w });
    chipsW = Math.max(chipsW, row.reduce((s, c) => s + c.w + 4, -4));
  }
  const chipH = chipSize + 6;
  const chipsHeight = chipRows.length ? chipRows.length * (chipH + 3) - 3 : 0;

  const imgBottom = topic.image?.align === 'bottom';

  let contentW = sideAlign && img ? rowW + sideW : Math.max(rowW, img?.width ?? 0);
  let contentH = rowH;
  if (img && sideAlign) contentH = Math.max(rowH, img.height);
  else if (img) contentH += img.height + 4;

  // ---- card of a planned task (XMind 27 screenshots of tasks.xmind): a progress bar with its percentage, a dotted
  // line, the dates with a pill of the days, then a chip per assignee
  const cardSize = Math.max(9, Math.round(style.fontSize * (role === 'central' ? 0.72 : 0.62)));
  const cardFont = `normal 400 ${cardSize}px ${style.fontFamily}`;
  let cardW = 0;
  let cardH = 0;
  const datesText = planned?.start !== undefined ? `${taskDate(localDay(planned.start))} - ${taskDate(localDay(planned.due ?? planned.start))}` : undefined;
  const daysText = planned?.days !== undefined ? taskDays(planned.days) : undefined;
  if (planned && datesText) {
    const pillW = width(daysText ?? '', cardFont) + cardSize * 1.4;
    cardW = Math.max(cardW, width(datesText, cardFont) + cardSize + pillW, 160);
    cardH += cardSize * 3.2 + cardSize * 2.4;
    if (planned.assignees.length) {
      cardW = Math.max(cardW, planned.assignees.reduce((sum, a) => sum + width(a, cardFont) + cardSize * 3, 0));
      cardH += cardSize * 2.6;
    }
  }
  if (cardH) {
    contentH += cardH;
    contentW = Math.max(contentW, cardW);
  }

  // bracket and quote shapes need room beside the text
  const quoteRoom = style.shape === 'singleBookQuote' || style.shape === 'doubleBookQuote' || style.shape === 'squareBracket' ? 12 : style.shape === 'singleQuote' || style.shape === 'doubleQuote' ? 32 : 0;
  const stackRoom = style.shape === 'stack' ? 7 : 0;
  const size = SHAPE_SIZE[style.shape];
  const W = stackRoom + (size?.room ?? 0) * 2 + Math.max(contentW + padX * 2 + quoteRoom * 2, style.shape === 'circle' ? contentH + padY * 2 : 0);
  // a hexagon needs room above and below the text for its pointed ends (Steps of Problem solving.xmind: 205px high for 3 lines)
  const H = contentH + padY * 2 + stackRoom + (style.shape === 'roundedHexagon' && role === 'central' ? 56 : 0);
  // ellipse-like shapes need extra room for the text corners
  const grow = (style.shape === 'ellipse' || style.shape === 'circle' || style.shape === 'diamond') && !(style.shape === 'circle' && declared !== undefined) ? 1.25 : 1;
  let Wf = Math.round(W * (grow > 1 ? grow : 1));
  let Hf = Math.round(H * (grow > 1 ? Math.min(grow, 1.2) : 1));
  // a circle is as wide as it is high (BCG-Matrix: bubbles with a declared width of 50 and two lines of text)
  if (style.shape === 'circle') Wf = Hf = Math.max(Wf, Hf);
  if (size?.grow && declared === undefined) {
    Wf = Math.round(Wf * size.grow);
    Hf = Math.round(Hf * size.grow);
  }
  if (size?.aspect) Hf = Math.max(Hf, Math.round(Wf * size.aspect));

  const result: ContentLayout = { width: Wf, height: Hf, lines: [], markers: [], indicators: [], chips: [], padding: [padX, padY], below: chipsHeight ? chipsHeight + 3 : 0 };
  const left = (Wf - stackRoom - contentW) / 2;
  let y = (Hf - stackRoom - contentH) / 2;

  const placeImage = (): void => {
    if (!img || !topic.image) return;
    result.image = { x: (Wf - img.width) / 2, y, width: img.width, height: img.height, src: topic.image.src };
    y += img.height + 4;
  };
  if (img && !imgBottom && !sideAlign) placeImage();

  // main row; with a side image the row is pushed to the other side and centred on the free height
  if (img && sideAlign && topic.image) {
    result.image = { x: sideAlign === 'left' ? left : left + contentW - img.width, y: (Hf - stackRoom - img.height) / 2, width: img.width, height: img.height, src: topic.image.src };
    y = (Hf - stackRoom - rowH) / 2;
  }
  // a task card's title row starts at the card's left edge (XMind 27)
  const rowLeft = sideAlign && img ? (sideAlign === 'left' ? left + sideW : left) : planned && cardH && role !== 'central' ? left : left + (contentW - rowW) / 2;
  let mx = input.markersAside ?? rowLeft + numW;
  for (const m of markerSpecs) {
    result.markers.push({ ...m, x: mx, y: y + (rowH - m.size) / 2 });
    mx += m.size + 2;
  }
  const textX0 = rowLeft + numW + markersW;
  const anchor = style.textAlign === 'center' ? 'middle' : style.textAlign === 'right' ? 'end' : 'start';
  const anchorX = style.textAlign === 'center' ? textX0 + textW / 2 : style.textAlign === 'right' ? textX0 + textW : textX0;
  let ly = y + (rowH - textH) / 2;
  for (const line of lines) {
    result.lines.push({ line, x: anchorX, y: ly + line.height / 2 + line.size * 0.35, anchor });
    ly += line.height;
  }
  if (input.numbering) {
    const first = result.lines[0];
    result.numbering = { text: input.numbering, x: rowLeft, y: first ? first.y : y + rowH / 2, font: baseRun.font, size: baseRun.size };
  }
  inds.forEach((spec, i) => result.indicators.push({ spec, x: textX0 + textW + GAP + i * (ICON + 2), y: y + (rowH - ICON) / 2 }));
  y += rowH;

  if (planned && datesText && cardH) {
    const cl = left;
    const cr = left + contentW;
    const card: TaskCard = { people: [], size: cardSize, left: cl, right: cr };
    y += cardSize * 0.9;
    const pct = `${Math.round(planned.progress * 100)}%`;
    const pctW = width(pct, cardFont);
    card.bar = { x: cl, y: y + cardSize * 0.6, width: cr - cl - pctW - cardSize * 0.8, progress: planned.progress, label: pct, labelX: cr };
    y += cardSize * 1.6;
    card.separatorY = y;
    y += cardSize * 0.7;
    const pillH = cardSize * 1.8;
    const pillW = width(daysText ?? '', cardFont) + cardSize * 1.4;
    card.dates = { x: cl, y: y + pillH / 2 + cardSize * 0.35, text: datesText, pill: { x: cl + width(datesText, cardFont) + cardSize, y, width: pillW, height: pillH, text: daysText ?? '' } };
    y += pillH + cardSize * 0.6;
    let px = cl;
    for (const a of planned.assignees) {
      const w = width(a, cardFont) + cardSize * 2.6;
      card.people.push({ x: px, y, width: w, height: cardSize * 2, text: a });
      px += w + cardSize * 0.4;
    }
    result.task = card;
  }

  if (chipRows.length) {
    // labels hang below the box, left-aligned with it
    let cy = Hf + 3;
    for (const row of chipRows) {
      let cx = 0;
      for (const c of row) {
        result.chips.push({ x: cx, y: cy, width: c.w, height: chipH, text: c.text, textX: cx + c.w / 2, textY: cy + chipH / 2 + chipSize * 0.35, size: chipSize });
        cx += c.w + 4;
      }
      cy += chipH + 3;
    }
  }
  if (img && imgBottom) {
    y += 4;
    placeImage();
  }
  return result;
}
