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

/**
 * Loads the known web fonts among `families` from Google Fonts (once per family).
 * Resolves true when at least one new font finished loading, so the caller can lay out again.
 */
export async function loadWebFonts(families: string[], doc: Document = activeDocument): Promise<boolean> {
  const todo = missingWebFonts(families);
  if (!todo.length) return false;
  for (const f of todo) {
    requested.add(f);
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?family=${WEB_FONTS[f]}&display=swap`;
    doc.head.appendChild(link);
  }
  const fonts = doc.fonts as FontFaceSet | undefined;
  if (!fonts) return false;
  const results = await Promise.all(
    todo.map(async (f) => {
      try {
        const name = WEB_FONTS[f]!.split(':')[0]!.replace(/\+/g, ' ');
        // the stylesheet must arrive before the face is known; wait for it, then load the face
        await new Promise<void>((resolve) => {
          const l = doc.head.querySelector(`link[href*="${WEB_FONTS[f]}"]`);
          if (!l) return resolve();
          l.addEventListener('load', () => resolve(), { once: true });
          l.addEventListener('error', () => resolve(), { once: true });
        });
        return (await fonts.load(`16px "${name}"`)).length > 0;
      } catch {
        return false;
      }
    }),
  );
  return results.some(Boolean);
}
