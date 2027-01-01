// Writes test/suite/extras.xmind: the smaller tools of xmind.com/structure ("Essential mind toolbox") that the other files
// do not have: topic links (to a topic and to another sheet), an audio note, a math equation, stickers.
// Field names come from the code of XMind 27: a topic link is `href: "xmind:#<id of a topic or sheet>"`; an audio note is
// the extension `org.xmind.ui.audionotes` with the recording in `resources` (`xap:` path) and `content: null`; an
// equation is the extension `org.xmind.ui.mathJax` with `content: { content: "<LaTeX>" }` plus the picture XMind drew
// from it as the topic's `image` (XMind draws it with MathJax; this plugin shows the stored picture and keeps the LaTeX).
// A sticker is a floating topic with a picture and no text. How XMind stores a sticker is not verified: open the file in
// XMind 27 and compare it with the sheet titles.
// Usage: node scripts/suite/extras.mjs
import { id, resetIds, writeXmind } from './lib.mjs';

resetIds('extras');

const T = (title, extra = {}, kids = []) => ({ id: id(), title, ...extra, children: { ...(extra.children ?? {}), ...(kids.length ? { attached: kids } : {}) } });
const sheet = (title, root, structure = 'org.xmind.ui.logic.right') => ({ id: id(), class: 'sheet', title, rootTopic: { class: 'topic', ...root, structureClass: structure } });
const ext = (provider, content, resources) => ({ provider, content, ...(resources && { resources }) });
const sheets = [];

// a silent mono recording, 0.25 s at 8 kHz, 8 bit (built by hand so that the bytes are always the same)
function wav() {
  const n = 2000;
  const b = new Uint8Array(44 + n);
  const v = new DataView(b.buffer);
  const tag = (o, s) => [...s].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
  tag(0, 'RIFF'); v.setUint32(4, 36 + n, true); tag(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); tag(36, 'data'); v.setUint32(40, n, true);
  b.fill(128, 44);
  return b;
}

const formula = (latex, text, w = 240, h = 60) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><title>${latex}</title><text x="${w / 2}" y="${h / 2 + 8}" text-anchor="middle" font-family="serif" font-size="26" font-style="italic">${text}</text></svg>`;
const resources = {
  'resources/aufnahme.wav': wav(),
  'resources/formel-1.svg': formula('E = mc^2', 'E = mc²', 140, 50),
  'resources/formel-2.svg': formula('x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', 'x = (−b ± √(b² − 4ac)) / 2a', 320, 60),
  'resources/sticker-stern.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><path d="M32 4l8 18 20 2-15 13 5 20-18-10-18 10 5-20L4 24l20-2z" fill="#ffc107" stroke="#e65100" stroke-width="3" stroke-linejoin="round"/></svg>',
  'resources/sticker-herz.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><path d="M32 56C8 38 6 22 16 14c7-5 14-2 16 4 2-6 9-9 16-4 10 8 8 24-16 42z" fill="#e53935" stroke="#7f0000" stroke-width="3" stroke-linejoin="round"/></svg>',
};

// ---- 1. topic links: to a topic of this sheet, back again, and to another sheet
{
  const ziel = T('Ziel des Links');
  const zweites = id();
  sheets.push(sheet('1 Themen-Links', T('Links', {}, [
    T('Springt zum Ziel', { href: `xmind:#${ziel.id}` }),
    T('Mit Notiz und Link', { href: `xmind:#${ziel.id}`, notes: { plain: { content: 'Eine Notiz neben dem Link.' } } }),
    ziel,
    T('Springt zum zweiten Blatt', { href: `xmind:#${zweites}` }),
  ])));
  sheets.push({ ...sheet('2 Ziel-Blatt', T('Zweites Blatt', {}, [T('Nur ein Thema')])), id: zweites });
}

// ---- 2. audio notes: one, and one next to a note and a link
sheets.push(sheet('3 Audio-Notizen', T('Audio', {}, [
  T('Mit Aufnahme', { extensions: [ext('org.xmind.ui.audionotes', null, ['xap:resources/aufnahme.wav'])] }),
  T('Aufnahme, Notiz und Link', {
    href: 'https://xmind.com',
    notes: { plain: { content: 'Eine Notiz.' } },
    extensions: [ext('org.xmind.ui.audionotes', null, ['xap:resources/aufnahme.wav'])],
  }),
  T('Ohne Aufnahme'),
])));

// ---- 3. equations: the LaTeX and the picture XMind drew from it
sheets.push(sheet('4 Formeln', T('Formeln', {}, [
  T('', { image: { src: 'xap:resources/formel-1.svg', width: 140, height: 50 }, extensions: [ext('org.xmind.ui.mathJax', { content: 'E = mc^2' })] }),
  T('', { image: { src: 'xap:resources/formel-2.svg', width: 320, height: 60 }, extensions: [ext('org.xmind.ui.mathJax', { content: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}' })] }),
  T('Formel mit Unterthema', { image: { src: 'xap:resources/formel-1.svg', width: 140, height: 50 }, extensions: [ext('org.xmind.ui.mathJax', { content: 'E = mc^2' })] }, [T('Unterthema')]),
])));

// ---- 4. stickers: floating topics with a picture and no text
{
  const r = T('Sticker', {}, [T('Haupt 1'), T('Haupt 2')]);
  r.children.detached = [
    T('', { position: { x: -260, y: -140 }, image: { src: 'xap:resources/sticker-stern.svg', width: 64, height: 64 } }),
    T('', { position: { x: 240, y: -140 }, image: { src: 'xap:resources/sticker-herz.svg', width: 64, height: 64 } }),
    T('', { position: { x: 0, y: 160 }, image: { src: 'xap:resources/sticker-stern.svg', width: 40, height: 40 } }),
  ];
  sheets.push(sheet('5 Sticker', r, 'org.xmind.ui.map.unbalanced'));
}

writeXmind('extras', sheets, { resources });
