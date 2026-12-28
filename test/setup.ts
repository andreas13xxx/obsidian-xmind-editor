// Obsidian provides `activeDocument`/`activeWindow`; mirror them in tests.
const g = globalThis as Record<string, unknown>;
if (typeof document !== 'undefined') g.activeDocument = document;
if (typeof window === 'undefined') g.window = globalThis;
g.activeWindow = g.window;

// Obsidian's global DOM helpers (the real ones build elements in activeDocument). They resolve the document when
// called, so they exist in every environment and only work where a DOM does.
interface ElOpts {
  cls?: string | string[];
  text?: string;
  title?: string;
  attr?: Record<string, string | number | boolean | null>;
  parent?: Node;
  prepend?: boolean;
}
function make(ns: string | null, tag: string, o?: ElOpts | string): Element {
  const d = g.activeDocument as Document;
  const el = ns ? d.createElementNS(ns, tag) : d.createElement(tag);
  const opts: ElOpts = typeof o === 'string' ? { cls: o } : (o ?? {});
  if (opts.cls) el.setAttribute('class', Array.isArray(opts.cls) ? opts.cls.join(' ') : opts.cls);
  if (opts.text !== undefined) el.textContent = opts.text;
  if (opts.title !== undefined) el.setAttribute('title', opts.title);
  for (const [k, v] of Object.entries(opts.attr ?? {})) if (v !== null) el.setAttribute(k, String(v));
  if (opts.parent) {
    if (opts.prepend) opts.parent.insertBefore(el, opts.parent.firstChild);
    else opts.parent.appendChild(el);
  }
  return el;
}
g.createEl = (tag: string, o?: ElOpts | string) => make(null, tag, o);
g.createDiv = (o?: ElOpts | string) => make(null, 'div', o);
g.createSpan = (o?: ElOpts | string) => make(null, 'span', o);
g.createSvg = (tag: string, o?: ElOpts | string) => make('http://www.w3.org/2000/svg', tag, o);
