/**
 * Notes carry `plain` text and optional simple `html`. The editor produces only the tags below;
 * everything else (also from files written by XMind) is flattened to text, so no script or style
 * from a file can reach the DOM.
 */
const ALLOWED = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DEL', 'UL', 'OL', 'LI', 'BR', 'P', 'DIV', 'SPAN']);

/** The cleaned note as DOM nodes (a detached <div>). */
export function sanitizeNoteNodes(html: string, doc: Document): HTMLElement {
  const src = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body;
  const out = doc.createElement('div');
  const copy = (from: Node, to: Node): void => {
    for (const n of Array.from(from.childNodes)) {
      if (n.nodeType === 3) to.appendChild(doc.createTextNode(n.textContent ?? ''));
      else if (n.nodeType === 1) {
        const e = n as Element;
        if (e.tagName === 'SCRIPT' || e.tagName === 'STYLE') continue;
        if (ALLOWED.has(e.tagName)) {
          const c = doc.createElement(e.tagName.toLowerCase());
          copy(e, c);
          to.appendChild(c);
        } else copy(e, to);
      }
    }
  };
  copy(src, out);
  return out;
}

export function sanitizeNoteHtml(html: string, doc: Document): string {
  return sanitizeNoteNodes(html, doc).innerHTML;
}

/** Puts the cleaned note into `el` as DOM nodes, never as markup. */
export function fillNoteHtml(el: HTMLElement, html: string, doc: Document): void {
  el.replaceChildren(...Array.from(sanitizeNoteNodes(html, doc).childNodes));
}

/** Puts plain text into `el`, one <div> per line. */
export function fillNotePlain(el: HTMLElement, text: string, doc: Document): void {
  el.replaceChildren(...Array.from(plainToNoteNodes(text, doc).childNodes));
}

/** Plain text of simple note HTML: block ends and <br> become line breaks, list items get "- ". */
export function noteHtmlToPlain(html: string, doc: Document): string {
  const root = sanitizeNoteNodes(html, doc);
  const lines: string[] = [];
  let cur = '';
  const flush = (): void => {
    lines.push(cur);
    cur = '';
  };
  const walk = (n: Node): void => {
    for (const c of Array.from(n.childNodes)) {
      if (c.nodeType === 3) cur += c.textContent ?? '';
      else if (c.nodeType === 1) {
        const tag = (c as Element).tagName;
        if (tag === 'BR') flush();
        else if (tag === 'LI') {
          if (cur) flush();
          cur = '- ';
          walk(c);
          flush();
        } else if (tag === 'DIV' || tag === 'P' || tag === 'UL' || tag === 'OL') {
          if (cur) flush();
          walk(c);
          if (cur) flush();
        } else walk(c);
      }
    }
  };
  walk(root);
  if (cur) flush();
  return lines.join('\n');
}

/** Plain text -> simple HTML (escaped, one <div> per line). */
function plainToNoteNodes(text: string, doc: Document): HTMLElement {
  const root = doc.createElement('div');
  for (const line of text.split('\n')) {
    const d = doc.createElement('div');
    if (line) d.textContent = line;
    else d.appendChild(doc.createElement('br'));
    root.appendChild(d);
  }
  return root;
}

export function plainToNoteHtml(text: string, doc: Document): string {
  return plainToNoteNodes(text, doc).innerHTML;
}
