// Writes samples/Beziehungen-Test.xmind: relationships (all shapes, arrow heads and line patterns XMind 27 names),
// summaries (all shapes, several ranges) and boundaries (all shapes, titles, master). Open it in XMind and take
// screenshots. The shape ids come from the XMind 27 app bundle.
// Usage: node scripts/make-relation-samples.mjs
import { zipSync, strToU8 } from 'fflate';
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const T = (title, extra = {}, kids = []) => ({ id: randomUUID(), title, ...extra, ...(kids.length ? { children: { attached: kids } } : {}) });
const sheet = (title, root, extra = {}) => ({ id: randomUUID(), class: 'sheet', title, rootTopic: { class: 'topic', ...root, structureClass: 'org.xmind.ui.logic.right' }, ...extra });
const style = (p) => ({ style: { id: randomUUID(), properties: p } });

/** One row per value: a start topic, a middle topic and the end topic two levels further; the relationship joins start and end. */
function relSheet(title, values, props) {
  const rels = [];
  const rows = values.map((v) => {
    const end = T(`Ziel ${v}`);
    const start = T(`Start ${v}`, {}, [T('…', {}, [end])]);
    rels.push({ id: randomUUID(), end1Id: start.id, end2Id: end.id, title: v, ...style(props(v)) });
    return start;
  });
  return sheet(title, T(title, {}, rows), { relationships: rels });
}

const REL_SHAPES = ['curved', 'straight', 'angled', 'zigzag', 'flexible', 'quad', 'threePoint'];
const ARROWS = ['triangle', 'normal', 'antiTriangle', 'spearhead', 'dot', 'ring', 'square', 'squarering', 'diamond', 'attached', 'doublearrow', 'eye', 'herringbone', 'hook', 'none'];
const PATTERNS = ['solid', 'dash', 'dot', 'dash-dot', 'dash-dot-dot', 'handdrawn-solid', 'handdrawn-dash'];
const SUMMARY_SHAPES = ['round', 'square', 'angle', 'bracket', 'curly', 'fold', 'sharp', 'straight'];
const BOUNDARY_SHAPES = ['roundedRect', 'rect', 'cross', 'focus', 'newboundary', 'polygon', 'roundedPolygon', 'scallops', 'tension', 'waves'];

const sheets = [
  relSheet('Beziehung Formen', REL_SHAPES, (v) => ({ 'shape-class': `org.xmind.relationshipShape.${v}` })),
  relSheet('Pfeilspitzen (Ende)', ARROWS, (v) => ({ 'shape-class': 'org.xmind.relationshipShape.straight', 'arrow-begin-class': 'org.xmind.arrowShape.none', 'arrow-end-class': `org.xmind.arrowShape.${v}` })),
  relSheet('Pfeilspitzen (Anfang)', ['triangle', 'dot', 'square', 'diamond', 'spearhead'], (v) => ({ 'shape-class': 'org.xmind.relationshipShape.straight', 'arrow-begin-class': `org.xmind.arrowShape.${v}`, 'arrow-end-class': 'org.xmind.arrowShape.none' })),
  relSheet('Beziehung Linienmuster', PATTERNS, (v) => ({ 'line-pattern': v, 'line-width': '2pt' })),
  relSheet('Beziehung ohne Stil', ['ohne Stil'], () => ({})),
];

// summaries: one main topic per shape, its three children, a summary over all three
const sumRows = SUMMARY_SHAPES.map((v) => {
  const t = T(v, {}, [T(`${v} 1`), T(`${v} 2`), T(`${v} 3`)]);
  const s = T(`Zusammenfassung ${v}`);
  const id = randomUUID();
  t.summaries = [{ id, range: '(0,2)', topicId: s.id, ...style({ 'shape-class': `org.xmind.summaryShape.${v}` }) }];
  t.children.summary = [s];
  return t;
});
sheets.push(sheet('Zusammenfassung Formen', T('Zusammenfassung Formen', {}, sumRows)));

// summary ranges: part of the children, two summaries on one topic, a summary of a summary, over main topics
{
  const a = T('Teilbereich', {}, [T('a1'), T('a2'), T('a3'), T('a4')]);
  const sa = T('nur a2-a3');
  a.summaries = [{ id: randomUUID(), range: '(1,2)', topicId: sa.id }];
  a.children.summary = [sa];
  const b = T('Zwei Zusammenfassungen', {}, [T('b1'), T('b2'), T('b3'), T('b4')]);
  const sb1 = T('b1-b2');
  const sb2 = T('b3-b4', {}, [T('Unter der Zusammenfassung')]);
  b.summaries = [{ id: randomUUID(), range: '(0,1)', topicId: sb1.id }, { id: randomUUID(), range: '(2,3)', topicId: sb2.id }];
  b.children.summary = [sb1, sb2];
  const c = T('Ein Kind', {}, [T('c1')]);
  const sc = T('nur c1');
  c.summaries = [{ id: randomUUID(), range: '(0,0)', topicId: sc.id }];
  c.children.summary = [sc];
  const root = T('Zusammenfassung Bereiche', {}, [a, b, c, T('Haupt 4'), T('Haupt 5')]);
  const sr = T('über Hauptthemen 4-5');
  root.summaries = [{ id: randomUUID(), range: '(3,4)', topicId: sr.id }];
  root.children.summary = [sr];
  sheets.push(sheet('Zusammenfassung Bereiche', root));
}

// boundaries: one main topic per shape with its children inside, the boundary titled with the shape
const bRows = BOUNDARY_SHAPES.map((v) => {
  const t = T(v, {}, [T(`${v} 1`), T(`${v} 2`)]);
  t.boundaries = [{ id: randomUUID(), range: '(0,1)', title: v, ...style({ 'shape-class': `org.xmind.boundaryShape.${v}` }) }];
  return t;
});
sheets.push(sheet('Rahmen Formen', T('Rahmen Formen', {}, bRows)));
{
  const m = T('Rahmen um sich selbst', {}, [T('m1'), T('m2')]);
  m.boundaries = [{ id: randomUUID(), range: 'master', title: 'master' }];
  const n = T('Rahmen ohne Titel', {}, [T('n1'), T('n2'), T('n3')]);
  n.boundaries = [{ id: randomUUID(), range: '(0,1)' }];
  const o = T('Verschachtelt', {}, [T('o1', {}, [T('o1a'), T('o1b')]), T('o2')]);
  o.boundaries = [{ id: randomUUID(), range: '(0,1)', title: 'außen' }];
  o.children.attached[0].boundaries = [{ id: randomUUID(), range: '(0,1)', title: 'innen' }];
  const root = T('Rahmen Bereiche', {}, [m, n, o, T('Haupt 4'), T('Haupt 5')]);
  root.boundaries = [{ id: randomUUID(), range: '(3,4)', title: 'über Hauptthemen' }];
  sheets.push(sheet('Rahmen Bereiche', root));
}

const files = {
  'content.json': strToU8(JSON.stringify(sheets)),
  'metadata.json': strToU8(JSON.stringify({ dataStructureVersion: '3', creator: { name: 'Vana', version: '27.01.05089' }, layoutEngineVersion: '5' })),
  'manifest.json': strToU8(JSON.stringify({ 'file-entries': { 'content.json': {}, 'metadata.json': {} } })),
};
mkdirSync('samples', { recursive: true });
writeFileSync('samples/Beziehungen-Test.xmind', zipSync(files));
console.log(`samples/Beziehungen-Test.xmind: ${sheets.length} sheets`);
