// Writes test/suite/content.xmind: everything a topic can carry besides its structure and look — several sheets,
// floating topics, callouts, numbering, labels, notes, links, images, attachments, tasks, folded branches, rich and
// long titles, other scripts, custom widths, equal width per level, the sheet's default structures, a legend, and
// fields the plugin does not know (they must survive a save).
// Usage: node scripts/suite/content.mjs
import { id, png, resetIds, writeXmind } from './lib.mjs';

resetIds('content');

const T = (title, extra = {}, kids = []) => ({ id: id(), title, ...extra, children: { ...(extra.children ?? {}), ...(kids.length ? { attached: kids } : {}) } });
const sheet = (title, root, structure = 'org.xmind.ui.logic.right', extra = {}) => ({ id: id(), class: 'sheet', title, rootTopic: { class: 'topic', ...root, structureClass: structure }, ...extra });
const style = (p) => ({ style: { id: id(), properties: p } });
const sub = () => [T('Unter 1'), T('Unter 2', {}, [T('Enkel')])];

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="28" fill="#ffb300" stroke="#e65100" stroke-width="4"/></svg>';
const resources = {
  'resources/bild-quer.png': png(120, 60, [80, 160, 230]),
  'resources/bild-hoch.png': png(40, 80, [230, 120, 80]),
  'resources/symbol.svg': svg,
  'resources/anhang.txt': 'Ein Anhang zum Testen.\n',
};
const ext = (provider, content) => ({ provider, content });
const sheets = [];

// ---- floating topics and callouts
{
  const root = T('Freie Themen', {}, [T('Haupt 1', {}, sub()), T('Haupt 2')]);
  root.children.detached = [
    T('Frei oben links', { position: { x: -320, y: -160 } }, [T('Kind 1'), T('Kind 2')]),
    T('Frei unten rechts', { position: { x: 260, y: 180 } }),
    T('Frei mit Struktur', { position: { x: 0, y: 260 }, structureClass: 'org.xmind.ui.org-chart.down' }, [T('a'), T('b'), T('c')]),
  ];
  root.children.attached[0].children.callout = [T('Sprechblase am Hauptthema')];
  root.children.attached[1].children.callout = [T('Erste Sprechblase'), T('Zweite Sprechblase')];
  sheets.push(sheet('Freie Themen und Sprechblasen', root, 'org.xmind.ui.map.unbalanced'));
}

// ---- numbering: every pattern, tiered and not, prefix and suffix
{
  const PATTERNS = ['numeral-arabic', 'lowercase-alpha', 'uppercase-alpha', 'lowercase-roman', 'uppercase-roman'];
  const rows = PATTERNS.map((p) => T(p, {}, [1, 2, 3].map((n) => T(`Punkt ${n}`, { extensions: [ext('org.xmind.ui.numbering', { pattern: p, tiered: false })] }, n === 2 ? [T('tiefer', { extensions: [ext('org.xmind.ui.numbering', { pattern: p, tiered: true })] })] : []))));
  rows.push(T('mit Präfix und Suffix', {}, [1, 2].map((n) => T(`Punkt ${n}`, { extensions: [ext('org.xmind.ui.numbering', { pattern: 'numeral-arabic', tiered: false, prefix: 'Schritt ', suffix: ':' })] }))));
  sheets.push(sheet('Nummerierung', T('Nummerierung', {}, rows)));
}

// ---- labels, notes, links, attachments, images
{
  const target = T('Ziel des Links');
  sheets.push(sheet('Inhalte', T('Inhalte', {}, [
    T('Labels', { labels: ['eins', 'zwei', 'drei', 'ein sehr langes Label'] }),
    T('Notiz', { notes: { plain: { content: 'Eine Notiz\nmit zwei Zeilen.' }, realHTML: { content: '<div>Eine Notiz</div><div><b>mit</b> <i>zwei</i> Zeilen.</div>' } } }),
    T('Web-Link', { href: 'https://example.org/' }),
    T('Themen-Link', { href: `xmind:#${target.id}` }),
    T('Obsidian-Link', { href: 'obsidian://open?vault=Test&file=Notiz' }),
    T('Anhang', { href: 'xap:resources/anhang.txt' }),
    T('Bild quer', { image: { src: 'xap:resources/bild-quer.png', width: 120, height: 60 } }),
    T('Bild hoch, links', { image: { src: 'xap:resources/bild-hoch.png', width: 40, height: 80, align: 'left' } }),
    T('Bild rechts', { image: { src: 'xap:resources/bild-hoch.png', width: 40, height: 80, align: 'right' } }),
    T('Bild oben', { image: { src: 'xap:resources/bild-quer.png', width: 60, height: 30, align: 'top' } }),
    T('Bild unten', { image: { src: 'xap:resources/bild-quer.png', width: 60, height: 30, align: 'bottom' } }),
    T('SVG-Bild', { image: { src: 'xap:resources/symbol.svg', width: 48, height: 48 } }),
    { id: id(), image: { src: 'xap:resources/bild-quer.png', width: 90, height: 45 } },
    T('Fehlendes Bild', { image: { src: 'xap:resources/gibt-es-nicht.png', width: 50, height: 50 } }),
    target,
  ])));
}

// ---- tasks (XMind 27 extension) and XMind 8 task data
sheets.push(sheet('Aufgaben', T('Aufgaben', {}, [
  T('offen', { extensions: [ext('org.xmind.ui.task', { status: 'todo' })] }),
  T('erledigt', { extensions: [ext('org.xmind.ui.task', { status: 'done' })] }),
  T('mit Unteraufgaben', { extensions: [ext('org.xmind.ui.task', { status: 'todo' })] }, [
    T('erledigt', { extensions: [ext('org.xmind.ui.task', { status: 'done' })] }),
    T('offen', { extensions: [ext('org.xmind.ui.task', { status: 'todo' })] }),
  ]),
  T('XMind-8-Aufgabe', { extensions: [ext('org.xmind.ui.taskInfo', [{ name: 'start-date', content: '2026-01-05' }, { name: 'duration', content: '3d' }, { name: 'assigned-to', content: 'Andrea' }])] }),
  T('Marker und Aufgabe', { markers: [{ markerId: 'priority-1' }, { markerId: 'task-half' }], extensions: [ext('org.xmind.ui.task', { status: 'todo' })] }),
])));

// ---- titles
sheets.push(sheet('Titel', T('Titel', {}, [
  T('Ein sehr langer Titel, der in mehrere Zeilen umbrechen muss, weil er viel zu lang für eine Zeile ist'),
  T('Zeile 1\nZeile 2\nZeile 3'),
  T('\nLeerzeile davor und danach\n'),
  T(''),
  T('Emoji 🌍🚀✅'),
  T('中文标题 日本語のタイトル 한국어'),
  T('مرحبا بالعالم (Arabisch)'),
  T('שלום עולם (Hebräisch)'),
  T('Sonderzeichen <>&"\' äöüß €'),
  T('Feste Breite 140 px, der Text bricht um', { customWidth: 140 }),
  T('Wortlang: Donaudampfschifffahrtsgesellschaftskapitän', { customWidth: 90 }),
  { id: id(), title: 'Formatierter Titel', attributedTitle: [{ text: 'Fett ' , 'fo:font-weight': 'bold' }, { text: 'kursiv ', 'fo:font-style': 'italic' }, { text: 'rot', 'fo:color': '#E53935' }] },
])));

// ---- folded branches and size
{
  const deep = (n) => (n === 0 ? T('Blatt') : T(`Ebene ${10 - n + 1}`, {}, [deep(n - 1)]));
  sheets.push(sheet('Eingeklappt und tief', T('Eingeklappt und tief', {}, [
    T('eingeklappt', { branch: 'folded' }, sub()),
    T('Unterthema eingeklappt', {}, [T('zu', { branch: 'folded' }, [T('versteckt')]), T('offen')]),
    deep(10),
  ])));
  sheets.push(sheet('Viele Themen', T('Viele Themen', {}, Array.from({ length: 40 }, (_, i) => T(`Thema ${i + 1}`, {}, i % 5 === 0 ? [T('a'), T('b'), T('c')] : []))), 'org.xmind.ui.map.unbalanced'));
  sheets.push(sheet('Nur Zentralthema', T('Nur Zentralthema')));
}

// ---- equal width per level, default structures of the sheet, legend
sheets.push(sheet('Gleiche Breite je Ebene', T('Gleiche Breite je Ebene', style({ 'alignment-by-level': 'actived' }), [T('kurz', {}, [T('x')]), T('ein viel längeres Hauptthema', {}, [T('ein langes Unterthema'), T('y')]), T('mittel')])));
sheets.push(sheet('Standard-Strukturen des Blatts', T('Standard-Strukturen', {}, [T('Haupt 1', {}, sub()), T('Haupt 2', {}, sub())]), undefined, {
  extensions: [ext('org.xmind.ui.skeleton.structure.style', { centralTopic: 'org.xmind.ui.map.clockwise', mainTopic: 'org.xmind.ui.org-chart.down' })],
}));
{
  const s = sheet('Legende', T('Legende', {}, [T('wichtig', { markers: [{ markerId: 'priority-1' }] }), T('Flagge', { markers: [{ markerId: 'flag-red' }, { markerId: 'star-yellow' }] }), T('ohne')]));
  s.legend = { visibility: 'visible', position: { x: 200, y: -120 }, markers: { 'priority-1': { name: 'Sehr wichtig' } } };
  sheets.push(s);
  const s2 = sheet('Legende ohne Position', T('Legende ohne Position', {}, [T('a', { markers: [{ markerId: 'smiley-smile' }] })]));
  s2.legend = { visibility: 'visible' };
  sheets.push(s2);
}

// ---- unknown fields on every level (must survive a save)
{
  const s = sheet('Unbekannte Felder', T('Unbekannte Felder', { zukunftFeld: { a: 1 }, extensions: [ext('org.example.unbekannt', { wert: 42 })] }, [T('Kind', { nochEinFeld: [1, 2, 3] })]));
  s.unbekanntesBlattFeld = 'bleibt erhalten';
  s.topicPositioning = 'fixed';
  sheets.push(s);
}

writeXmind('content', sheets, { resources });
