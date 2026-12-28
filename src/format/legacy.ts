/**
 * Read-only import of XMind 8 / ZEN-era XML (`content.xml` with `<xmap-content>`).
 * Uses the platform DOMParser (browser, Obsidian; jsdom in tests).
 *
 * shortcut: rich (HTML) notes become plain text, relationship control points (polar in XML) and
 * sheet themes are dropped, unresolved `style-id`s are ignored. Upgrade when real XMind 8 samples exist.
 */
import {
  createTopic,
  newId,
  type Boundary,
  type IndexRange,
  type Relationship,
  type Sheet,
  type Style,
  type Summary,
  type Topic,
} from '../model/types';
import { XmindFormatError } from './types';

const kids = (el: Element, name: string): Element[] =>
  Array.from(el.children).filter((c) => c.localName === name);
const kid = (el: Element, name: string): Element | undefined => kids(el, name)[0];

/** Attribute by local name, ignoring the namespace prefix (xlink:href, svg:x, xhtml:src ...). */
function attr(el: Element, local: string): string | undefined {
  for (const a of Array.from(el.attributes)) if (a.localName === local) return a.value;
  return undefined;
}

function parseXml(text: string, what: string): Document {
  if (typeof DOMParser === 'undefined') {
    throw new XmindFormatError('This environment has no DOMParser; cannot import XMind 8 files');
  }
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new XmindFormatError(`${what} is not valid XML`);
  }
  return doc;
}

/** style-id -> Style from styles.xml (`<style id><*-properties attr.../></style>`). */
function readStyles(xml: string | undefined): Map<string, Style> {
  const map = new Map<string, Style>();
  if (!xml) return map;
  const doc = parseXml(xml, 'styles.xml');
  for (const st of Array.from(doc.getElementsByTagName('style'))) {
    const id = st.getAttribute('id');
    const props = Array.from(st.children).find((c) => c.localName.endsWith('-properties'));
    if (!id || !props) continue;
    const properties: Record<string, string> = {};
    for (const a of Array.from(props.attributes)) {
      if (a.name.startsWith('xmlns')) continue;
      properties[a.name] = a.value;
    }
    map.set(id, { id, properties, extra: {} });
  }
  return map;
}

function parseRange(v: string | null): IndexRange | 'master' | undefined {
  if (v === 'master') return 'master';
  const m = v ? /^\((\d+),(\d+)\)$/.exec(v) : null;
  return m ? { start: Number(m[1]), end: Number(m[2]) } : undefined;
}

/** `xap:attachments/x` -> `xap:resources/x` (files are renamed the same way in index.ts). */
const fixSrc = (s: string): string => s.replace(/^xap:attachments\//, 'xap:resources/');

function readTopic(el: Element, styles: Map<string, Style>): Topic {
  const t = createTopic(kid(el, 'title')?.textContent ?? '', { id: el.getAttribute('id') ?? newId() });
  const sc = el.getAttribute('structure-class');
  if (sc) t.structureClass = sc;
  t.folded = el.getAttribute('branch') === 'folded';
  const href = attr(el, 'href');
  if (href) t.href = fixSrc(href);
  const styleId = el.getAttribute('style-id');
  const style = styleId ? styles.get(styleId) : undefined;
  if (style) t.style = structuredClone(style);

  const pos = kid(el, 'position');
  if (pos) {
    const x = Number(attr(pos, 'x'));
    const y = Number(attr(pos, 'y'));
    if (Number.isFinite(x) && Number.isFinite(y)) t.position = { x, y };
  }
  const markers = kid(el, 'marker-refs');
  if (markers) {
    t.markers = kids(markers, 'marker-ref').flatMap((m) => {
      const markerId = m.getAttribute('marker-id');
      return markerId ? [{ markerId, extra: {} }] : [];
    });
  }
  const labels = kid(el, 'labels');
  if (labels) t.labels = kids(labels, 'label').map((l) => l.textContent ?? '');
  const notesEl = kid(el, 'notes');
  const plain = notesEl && kid(notesEl, 'plain');
  if (plain) t.notes = { plain: plain.textContent ?? '', extra: {} };
  const img = Array.from(el.children).find((c) => c.localName === 'img');
  const src = img && attr(img, 'src');
  if (img && src) {
    const w = Number(attr(img, 'width'));
    const h = Number(attr(img, 'height'));
    t.image = {
      src: fixSrc(src),
      ...(Number.isFinite(w) && attr(img, 'width') !== undefined && { width: w }),
      ...(Number.isFinite(h) && attr(img, 'height') !== undefined && { height: h }),
      ...(attr(img, 'align') && { align: attr(img, 'align') }),
      extra: {},
    };
  }

  const children = kid(el, 'children');
  if (children) {
    for (const group of kids(children, 'topics')) {
      const topics = kids(group, 'topic').map((c) => readTopic(c, styles));
      const type = group.getAttribute('type') ?? 'attached';
      if (type === 'attached' || type === 'detached' || type === 'callout' || type === 'summary') {
        t.children[type].push(...topics);
      } else {
        (t.children.other[type] ??= []).push(...topics);
      }
    }
  }

  const bs = kid(el, 'boundaries');
  if (bs) {
    t.boundaries = kids(bs, 'boundary').flatMap((b): Boundary[] => {
      const range = parseRange(b.getAttribute('range'));
      if (!range) return [];
      const bStyle = styles.get(b.getAttribute('style-id') ?? '');
      const title = kid(b, 'title')?.textContent;
      return [{
        id: b.getAttribute('id') ?? newId(),
        range,
        ...(title && { title }),
        ...(bStyle && { style: structuredClone(bStyle) }),
        extra: {},
      }];
    });
  }
  const ss = kid(el, 'summaries');
  if (ss) {
    t.summaries = kids(ss, 'summary').flatMap((s): Summary[] => {
      const range = parseRange(s.getAttribute('range'));
      const topicId = s.getAttribute('topic-id');
      if (!range || range === 'master' || !topicId) return [];
      const sStyle = styles.get(s.getAttribute('style-id') ?? '');
      return [{
        id: s.getAttribute('id') ?? newId(),
        range,
        topicId,
        ...(sStyle && { style: structuredClone(sStyle) }),
        extra: {},
      }];
    });
  }
  return t;
}

export function decodeLegacy(contentXml: string, stylesXml?: string): Sheet[] {
  const doc = parseXml(contentXml, 'content.xml');
  const root = doc.documentElement;
  if (root.localName !== 'xmap-content') {
    throw new XmindFormatError('content.xml is not an XMind map (no <xmap-content>)');
  }
  const styles = readStyles(stylesXml);
  const sheets = kids(root, 'sheet').map((s): Sheet => {
    const topicEl = kid(s, 'topic');
    if (!topicEl) throw new XmindFormatError('A sheet in content.xml has no root topic');
    const relationships = kids(kid(s, 'relationships') ?? s, 'relationship').flatMap((r): Relationship[] => {
      const end1Id = r.getAttribute('end1');
      const end2Id = r.getAttribute('end2');
      if (!end1Id || !end2Id) return [];
      const style = styles.get(r.getAttribute('style-id') ?? '');
      const title = kid(r, 'title')?.textContent;
      return [{
        id: r.getAttribute('id') ?? newId(),
        end1Id,
        end2Id,
        ...(title && { title }),
        ...(style && { style: structuredClone(style) }),
        extra: {},
      }];
    });
    const sheetStyle = styles.get(s.getAttribute('style-id') ?? '');
    return {
      id: s.getAttribute('id') ?? newId(),
      title: kid(s, 'title')?.textContent ?? '',
      rootTopic: readTopic(topicEl, styles),
      relationships,
      ...(sheetStyle && { style: structuredClone(sheetStyle) }),
      zones: [],
      extra: {},
    };
  });
  if (sheets.length === 0) throw new XmindFormatError('content.xml contains no sheets');
  return sheets;
}
