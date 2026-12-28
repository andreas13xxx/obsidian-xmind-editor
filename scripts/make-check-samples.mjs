// Writes samples/Pruefungen-Test.xmind: the checks still open after the structure, marker and relationship rounds
// (big arrow heads, upward branch-aligned trees, symmetric timelines with more sub-topics, a long boundary title) and
// the groups not started yet (text styles, topic shapes, branch lines, notes / links / attachments, themes).
// Open it in XMind 27 at 100 % zoom and take screenshots. The ids of shapes and lines come from the XMind 27 app.
// Usage: node scripts/make-check-samples.mjs
import { zipSync, strToU8 } from 'fflate';
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const T = (title, extra = {}, kids = []) => ({ id: randomUUID(), title, ...extra, ...(kids.length ? { children: { attached: kids } } : {}) });
const sheet = (title, root, structure = 'org.xmind.ui.logic.right', extra = {}) => ({ id: randomUUID(), class: 'sheet', title, rootTopic: { class: 'topic', ...root, structureClass: structure }, ...extra });
const style = (p) => ({ style: { id: randomUUID(), properties: p } });
const sub = () => [T('Unter 1'), T('Unter 2', {}, [T('Enkel')])];
const sheets = [];

// ---- open checks
{
  // big heads: 4pt lines, a long way between the topics
  const ARROWS = ['triangle', 'antiTriangle', 'spearhead', 'dot', 'square', 'diamond', 'attached', 'herringbone', 'hook', 'normal', 'ring', 'squarering', 'doublearrow', 'eye'];
  const rels = [];
  const rows = ARROWS.map((v) => {
    const end = T(`Ziel ${v}`);
    const start = T(`Start ${v}`, {}, [T('…', {}, [T('…', {}, [end])])]);
    rels.push({ id: randomUUID(), end1Id: start.id, end2Id: end.id, ...style({ 'shape-class': 'org.xmind.relationshipShape.straight', 'line-width': '4pt', 'line-pattern': 'solid', 'arrow-begin-class': 'org.xmind.arrowShape.none', 'arrow-end-class': `org.xmind.arrowShape.${v}` }) });
    return start;
  });
  sheets.push(sheet('Pfeilspitzen groß', T('Pfeilspitzen groß', {}, rows), 'org.xmind.ui.logic.right', { relationships: rels }));
}
for (const id of ['tree.branch-aligned.right.btt', 'tree.branch-aligned.left.btt', 'timeline.vertical.btt', 'treetable.bottomtitle', 'grid.brainstorming.root']) {
  sheets.push(sheet(`${id} (100 %)`, T(id, {}, [T('Haupt 1', {}, sub()), T('Haupt 2', {}, [T('Unter 1')]), T('Haupt 3')]), `org.xmind.ui.${id}`));
}
sheets.push(sheet('symmetric mit 4-6 Unterthemen', T('symmetric', {}, [4, 5, 6, 1, 2].map((n) => T(`Haupt mit ${n}`, {}, Array.from({ length: n }, (_, i) => T(`Unter ${i + 1}`)))) ), 'org.xmind.ui.timeline.through.symmetric.vertical'));
{
  const a = T('Langer Rahmen-Titel', {}, [T('a1'), T('a2')]);
  a.boundaries = [{ id: randomUUID(), range: '(0,1)', title: 'Ein langer Titel für einen schmalen Rahmen, der umbrechen muss' }];
  const b = T('Darunter', {}, [T('b1')]);
  sheets.push(sheet('Rahmen mit langem Titel', T('Rahmen mit langem Titel', {}, [a, b])));
}

// ---- text styles
sheets.push(sheet('Textstile', T('Textstile', {}, [
  T('fett', style({ 'fo:font-weight': 'bold' })),
  T('kursiv', style({ 'fo:font-style': 'italic' })),
  T('unterstrichen', style({ 'fo:text-decoration': 'underline' })),
  T('durchgestrichen', style({ 'fo:text-decoration': 'line-through' })),
  T('unter- und durchgestrichen', style({ 'fo:text-decoration': 'underline line-through' })),
  T('GROSS (uppercase)', style({ 'fo:text-transform': 'uppercase' })),
  T('klein (lowercase)', style({ 'fo:text-transform': 'lowercase' })),
  T('erster buchstabe groß (capitalize)', style({ 'fo:text-transform': 'capitalize' })),
  T('Größe 10', style({ 'fo:font-size': '10pt' })),
  T('Größe 28', style({ 'fo:font-size': '28pt' })),
  T('rote Schrift', style({ 'fo:color': '#E53935' })),
  T('Serif (Georgia)', style({ 'fo:font-family': 'Georgia' })),
  T('Monospace (Courier New)', style({ 'fo:font-family': 'Courier New' })),
  T('links\nausgerichtet\nmehrzeilig', style({ 'fo:text-align': 'left' })),
  T('mittig\nausgerichtet\nmehrzeilig', style({ 'fo:text-align': 'center' })),
  T('rechts\nausgerichtet\nmehrzeilig', style({ 'fo:text-align': 'right' })),
  T('fest 120 px breit, der Text bricht um', { customWidth: 120 }),
])));

// ---- topic shapes (all ids of XMind 27), two sheets
const SHAPES = ['rect', 'roundedRect', 'ellipse', 'circle', 'diamond', 'cutdiamond', 'hexagon', 'roundedhexagon', 'parallelogram', 'trapezoid', 'cloud', 'newcloud', 'simpleCloud', 'underline', 'doubleunderline', 'noBorder', 'stack', 'shadowCard', 'card', 'bookmark', 'callout', 'label', 'flag', 'heart', 'star', 'shield', 'leaf', 'waterdrop', 'ellipserect', 'ellipticrectangle', 'doubleroundedangle', 'singlebreakangle', 'singlebreakanglewithline',
  'squareBracket', 'roundBracket', 'curlyBracket', 'singleBookQuote', 'doubleBookQuote', 'squareQuote', 'doubleQuote', 'fatLeftArrow', 'fatRightArrow', 'handDrawnRect', 'handDrawnRoundedRect', 'handDrawnEllipse', 'handDrawnUnderline', 'data', 'database', 'decision', 'delay', 'document', 'multiDocument', 'manualInput', 'manualOperation', 'offPageReference', 'onPageReference', 'predefinedProcess', 'matrixMain'];
const half = Math.ceil(SHAPES.length / 2);
for (const [i, part] of [SHAPES.slice(0, half), SHAPES.slice(half)].entries()) {
  sheets.push(sheet(`Formen ${i + 1}`, T(`Formen ${i + 1}`, {}, part.map((v) => T(v, style({ 'shape-class': `org.xmind.topicShape.${v}`, 'svg:fill': '#E3F2FD', 'fill-pattern': 'solid', 'border-line-width': '2pt', 'border-line-color': '#1E88E5' })))), 'org.xmind.ui.map.unbalanced'));
}
sheets.push(sheet('Rahmen der Themen', T('Rahmen der Themen', {}, [
  T('Rand 1pt', style({ 'border-line-width': '1pt', 'border-line-color': '#000000' })),
  T('Rand 4pt', style({ 'border-line-width': '4pt', 'border-line-color': '#000000' })),
  T('Rand gestrichelt', style({ 'border-line-width': '2pt', 'border-line-color': '#000000', 'border-line-pattern': 'dash' })),
  T('Rand gepunktet', style({ 'border-line-width': '2pt', 'border-line-color': '#000000', 'border-line-pattern': 'dot' })),
  T('Rand dash-dot', style({ 'border-line-width': '2pt', 'border-line-color': '#000000', 'border-line-pattern': 'dash-dot' })),
  T('kein Rand', style({ 'border-line-width': '0pt' })),
  T('keine Füllung', style({ 'fill-pattern': 'none' })),
  T('Füllung rot', style({ 'svg:fill': '#E53935', 'fill-pattern': 'solid' })),
  T('Deckkraft 40 %', style({ 'svg:fill': '#E53935', 'fill-pattern': 'solid', 'svg:opacity': '0.4' })),
])));

// ---- branch lines: one main topic per form, its children show the lines
const FORMS = ['curve', 'bight', 'arrowedCurve', 'straight', 'elbow', 'roundedElbow', 'fold', 'roundedfold', 'brace', 'timeline', 'none'];
sheets.push(sheet('Zweiglinien Formen', T('Zweiglinien Formen', {}, FORMS.map((v) => T(v, style({ 'line-class': `org.xmind.branchConnection.${v}` }), [T(`${v} 1`), T(`${v} 2`), T(`${v} 3`)])))));
sheets.push(sheet('Zweiglinien Breite und Muster', T('Zweiglinien Breite und Muster', {}, [
  T('1pt', style({ 'line-width': '1pt' }), sub()),
  T('5pt', style({ 'line-width': '5pt' }), sub()),
  T('dash', style({ 'line-pattern': 'dash' }), sub()),
  T('dot', style({ 'line-pattern': 'dot' }), sub()),
  T('dash-dot', style({ 'line-pattern': 'dash-dot' }), sub()),
  T('rot', style({ 'line-color': '#E53935' }), sub()),
  T('verjüngt', style({ 'line-tapered': 'tapered', 'line-width': '5pt' }), sub()),
  T('Pfeil am Ende', style({ 'arrow-end-class': 'org.xmind.arrowShape.triangle' }), sub()),
  T('Pfeil am Anfang', style({ 'arrow-begin-class': 'org.xmind.arrowShape.dot' }), sub()),
]), 'org.xmind.ui.map.unbalanced'));

// ---- notes, links, attachments, labels
const linkTarget = T('Ziel des Themen-Links');
sheets.push(sheet('Notizen Links Anhänge', T('Notizen Links Anhänge', {}, [
  T('Notiz kurz', { notes: { plain: { content: 'Eine kurze Notiz.' } } }),
  T('Notiz lang mit Format', { notes: { plain: { content: 'Erste Zeile\nZweite Zeile fett\nListe: eins, zwei' }, realHTML: { content: '<div>Erste Zeile</div><div><b>Zweite Zeile fett</b></div><ul><li>eins</li><li>zwei</li></ul>' } } }),
  T('Web-Link', { href: 'https://obsidian.md' }),
  T('Link auf ein Thema', { href: `xmind:#${linkTarget.id}` }),
  T('Datei-Link', { href: 'file:///Users/Shared/beispiel.pdf' }),
  T('Anhang', { href: 'xap:resources/anhang.txt' }),
  T('Labels', { labels: ['eins', 'zwei', 'drei'] }),
  T('Alles zusammen', { notes: { plain: { content: 'Notiz' } }, href: 'https://obsidian.md', labels: ['Label'], markers: [{ markerId: 'priority-1' }] }),
  linkTarget,
])));

// ---- themes: the same small map on six sheets; in XMind give each sheet a different theme, then save
for (let i = 1; i <= 6; i++) {
  sheets.push(sheet(`Theme ${i} (in XMind wählen)`, T(`Theme ${i}`, {}, [T('Haupt 1', {}, sub()), T('Haupt 2', {}, [T('Unter 1')]), T('Haupt 3'), T('Haupt 4', {}, sub())]), 'org.xmind.ui.map.unbalanced'));
}

const files = {
  'content.json': strToU8(JSON.stringify(sheets)),
  'metadata.json': strToU8(JSON.stringify({ dataStructureVersion: '3', creator: { name: 'Vana', version: '27.01.05089' }, layoutEngineVersion: '5' })),
  'manifest.json': strToU8(JSON.stringify({ 'file-entries': { 'content.json': {}, 'metadata.json': {}, 'resources/anhang.txt': {} } })),
  'resources/anhang.txt': strToU8('Ein Anhang zum Testen.\n'),
};
mkdirSync('samples', { recursive: true });
writeFileSync('samples/Pruefungen-Test.xmind', zipSync(files));
console.log(`samples/Pruefungen-Test.xmind: ${sheets.length} sheets`);
