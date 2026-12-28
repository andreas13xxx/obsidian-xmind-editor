import { requestUrl } from 'obsidian';

/** Open fonts that XMind maps use and that Google Fonts serves. Key: lower-case family name. */
export const WEB_FONTS: Readonly<Record<string, string>> = {
  arvo: 'Arvo:wght@400;700',
  montserrat: 'Montserrat:wght@400;500;600;700',
  roboto: 'Roboto:wght@400;500;700',
  'open sans': 'Open+Sans:wght@400;600;700',
  lato: 'Lato:wght@400;700',
  'source sans pro': 'Source+Sans+3:wght@400;600;700',
  merriweather: 'Merriweather:wght@400;700',
  'playfair display': 'Playfair+Display:wght@400;700',
  poppins: 'Poppins:wght@400;500;600;700',
};

const requested = new Set<string>();

/** First family of every `font-family` list in the rendered SVG. */
export function usedFamilies(root: Element): string[] {
  const out = new Set<string>();
  const nodes = [root, ...Array.from(root.querySelectorAll('[font-family]'))];
  for (const n of nodes) {
    const v = n.getAttribute('font-family');
    if (!v) continue;
    for (const part of v.split(',')) out.add(part.trim().replace(/^["']|["']$/g, '').toLowerCase());
  }
  return [...out].filter(Boolean);
}

/** Known web fonts among `families` that were not requested yet. */
export function missingWebFonts(families: string[]): string[] {
  return families.filter((f) => WEB_FONTS[f] !== undefined && !requested.has(f));
}

/** One `@font-face` rule of a Google Fonts stylesheet. */
interface FaceRule {
  family: string;
  src: string;
  weight: string;
  style: string;
  unicodeRange?: string;
}

/** Reads the `@font-face` rules out of a stylesheet. */
export function parseFontFaces(css: string): FaceRule[] {
  const out: FaceRule[] = [];
  for (const m of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const body = m[1]!;
    const get = (k: string): string | undefined => new RegExp(`${k}\\s*:\\s*([^;]+)`).exec(body)?.[1]?.trim();
    const family = get('font-family')?.replace(/^["']|["']$/g, '');
    const src = get('src');
    if (!family || !src) continue;
    out.push({ family, src, weight: get('font-weight') ?? '400', style: get('font-style') ?? 'normal', unicodeRange: get('unicode-range') });
  }
  return out;
}

/**
 * Loads the known web fonts among `families` from Google Fonts (once per family).
 * Resolves true when at least one new font finished loading, so the caller can lay out again.
 * The stylesheet is read as text and its faces are added as FontFace objects, so no <link> element is needed.
 */
export async function loadWebFonts(families: string[], doc: Document = activeDocument): Promise<boolean> {
  const todo = missingWebFonts(families);
  if (!todo.length) return false;
  const fonts = doc.fonts as FontFaceSet | undefined;
  if (!fonts) return false;
  for (const f of todo) requested.add(f);
  const results = await Promise.all(
    todo.map(async (f) => {
      try {
        const res = await requestUrl({ url: `https://fonts.googleapis.com/css2?family=${WEB_FONTS[f]}&display=swap` });
        const faces = parseFontFaces(res.text);
        for (const r of faces) {
          const face = new FontFace(r.family, r.src, { weight: r.weight, style: r.style, unicodeRange: r.unicodeRange });
          fonts.add(face);
        }
        const name = WEB_FONTS[f]!.split(':')[0]!.replace(/\+/g, ' ');
        // every weight of the family, so bold text is measured with the real face too
        const weights = [...new Set(faces.map((r) => r.weight))];
        const loaded = await Promise.all(weights.map((w) => fonts.load(`${w} 16px "${name}"`)));
        if (!loaded.some((l) => l.length > 0)) requested.delete(f);
        return loaded.some((l) => l.length > 0);
      } catch (e) {
        requested.delete(f); // allow a retry (offline, blocked, 5xx)
        console.error(`[map-weaver] could not load the web font "${f}"`, e);
        return false;
      }
    }),
  );
  return results.some(Boolean);
}
