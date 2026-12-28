// Obsidian provides `activeDocument`/`activeWindow`; mirror them in tests.
const g = globalThis as Record<string, unknown>;
if (typeof document !== 'undefined') g.activeDocument = document;
if (typeof window === 'undefined') g.window = globalThis;
g.activeWindow = g.window;

// Obsidian's global DOM helpers (the real ones build elements in activeDocument).
if (typeof document !== 'undefined') {
  g.createEl = (tag: string, o?: { cls?: string; text?: string; attr?: Record<string, string> }) => {
    const el = document.createElement(tag);
    if (o?.cls) el.className = o.cls;
    if (o?.text !== undefined) el.textContent = o.text;
    for (const [k, v] of Object.entries(o?.attr ?? {})) el.setAttribute(k, v);
    return el;
  };
  g.createDiv = (o?: { cls?: string; text?: string }) => (g.createEl as (t: string, o?: unknown) => HTMLElement)('div', o);
  g.createSvg = (tag: string) => document.createElementNS('http://www.w3.org/2000/svg', tag);
}
