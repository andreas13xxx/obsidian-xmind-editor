/** Tiny SVG DOM helpers shared by the render modules. */
export const SVG_NS = 'http://www.w3.org/2000/svg';

export type Attrs = Record<string, string | number | undefined>;

export function el<K extends keyof SVGElementTagNameMap>(
  doc: Document,
  tag: K,
  attrs: Attrs = {},
  children: Array<Node | undefined> = [],
): SVGElementTagNameMap[K] {
  const e = doc.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined) e.setAttribute(k, String(v));
  for (const c of children) if (c) e.appendChild(c);
  return e;
}

/**
 * Sets a paint-like property. `var(...)` values do not work in presentation attributes,
 * so those go into the inline style; concrete colours stay attributes (exports stay plain).
 */
export function paint(e: Element, prop: string, value: string | undefined): void {
  if (value === undefined) return;
  if (value.includes('var(')) {
    // A stroke goes into a custom property that styles.css applies ([style*='--mw-stroke'], inside any .mw-svg),
    // so that the hover and selection rules can still override it without !important.
    const decl = prop === 'stroke' ? `--mw-stroke:${value}` : `${prop}:${value}`;
    const old = e.getAttribute('style') ?? '';
    e.setAttribute('style', `${old}${old && !old.endsWith(';') ? ';' : ''}${decl};`);
  } else {
    e.setAttribute(prop, value);
  }
}

export function titleEl(doc: Document, text: string): SVGTitleElement {
  const t = el(doc, 'title');
  t.textContent = text;
  return t;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}

export function mimeOf(path: string, bytes?: Uint8Array): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  const byExt: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    webp: 'image/webp',
    bmp: 'image/bmp',
  };
  if (byExt[ext]) return byExt[ext];
  if (bytes && bytes[0] === 0x89 && bytes[1] === 0x50) return 'image/png';
  if (bytes && bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
  return 'application/octet-stream';
}

/** Natural size of an image from its header (png, gif, jpeg, svg, webp). */
export function imageSize(bytes: Uint8Array, mime: string): { width: number; height: number } | undefined {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (mime === 'image/png' && bytes.length >= 24) return { width: dv.getUint32(16), height: dv.getUint32(20) };
    if (mime === 'image/gif' && bytes.length >= 10) return { width: dv.getUint16(6, true), height: dv.getUint16(8, true) };
    if (mime === 'image/jpeg') {
      let i = 2;
      while (i + 9 < bytes.length) {
        if (bytes[i] !== 0xff) {
          i += 1;
          continue;
        }
        const marker = bytes[i + 1] ?? 0;
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc)
          return { height: dv.getUint16(i + 5), width: dv.getUint16(i + 7) };
        i += 2 + dv.getUint16(i + 2);
      }
    }
    if (mime === 'image/webp' && bytes.length >= 30) {
      const tag = String.fromCharCode(...bytes.subarray(12, 16));
      if (tag === 'VP8X') return { width: 1 + (dv.getUint8(24) | (dv.getUint8(25) << 8) | (dv.getUint8(26) << 16)), height: 1 + (dv.getUint8(27) | (dv.getUint8(28) << 8) | (dv.getUint8(29) << 16)) };
      if (tag === 'VP8 ') return { width: dv.getUint16(26, true) & 0x3fff, height: dv.getUint16(28, true) & 0x3fff };
      if (tag === 'VP8L') {
        const b = dv.getUint32(21, true);
        return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
      }
    }
    if (mime === 'image/svg+xml') {
      const text = new TextDecoder().decode(bytes.subarray(0, 2048));
      const vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(text);
      if (vb) return { width: Number(vb[1]), height: Number(vb[2]) };
      const w = /\swidth\s*=\s*["']([\d.]+)/.exec(text);
      const h = /\sheight\s*=\s*["']([\d.]+)/.exec(text);
      if (w && h) return { width: Number(w[1]), height: Number(h[1]) };
    }
  } catch {
    return undefined; // truncated header: caller falls back to a default size
  }
  return undefined;
}
