// Writes samples/Strukturen-Test-2.xmind (the structures Map Weaver does not lay out yet): one sheet per structure id, all with the same small tree,
// so each one can be opened in XMind and photographed. Usage: node scripts/make-structure-samples.mjs
import { zipSync, strToU8 } from 'fflate';
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const P = 'org.xmind.ui.';
// [id, note]. "guess" = id not seen in any real file yet; XMind may ignore it, which is also a useful answer.
const STRUCTURES = [
  ['logic-chart.right', 'Alias von logic.right?'],
  ['logic-chart.left', 'Alias von logic.left?'],
  ['timeline.horizontal.up', 'Teil 2'],
  ['timeline.horizontal.down', 'Teil 2'],
  ['timeline.horizontal.rtl', 'Teil 2'],
  ['timeline.sided.horizontal.rtl', 'Teil 2'],
  ['timeline.vertical.btt', 'Teil 2'],
  ['timeline.through.vertical.btt', 'Teil 2'],
  ['timeline.through.symmetric.vertical', 'Teil 2'],
  ['timeline.through.symmetric.vertical.btt', 'Teil 2'],
  ['tree.right.btt', 'Teil 2'],
  ['tree.left.btt', 'Teil 2'],
  ['tree.branch-aligned.right', 'Teil 2'],
  ['tree.branch-aligned.left', 'Teil 2'],
  ['tree.branch-aligned.right.btt', 'Teil 2'],
  ['tree.branch-aligned.left.btt', 'Teil 2'],
  ['map.unbalanced.symmetric', 'Teil 2'],
  ['map.floating', 'Teil 2'],
  ['map.floating.clockwise', 'Teil 2'],
  ['map.floating.anticlockwise', 'Teil 2'],
  ['treetable.righttitle', 'Teil 2'],
  ['treetable.bottomtitle', 'Teil 2'],
  ['grid', 'Zellen-Raster, 3 Spalten'],
  ['grid.brainstorming.root', 'Teil 2'],
];

const T = (title, kids = []) => ({
  id: randomUUID(),
  title,
  ...(kids.length ? { children: { attached: kids } } : {}),
});

const tree = () => [
  T('Haupt 1', [T('Unter 1.1'), T('Unter 1.2'), T('Unter 1.3')]),
  T('Haupt 2', [T('Unter 2.1', [T('Enkel 2.1.1'), T('Enkel 2.1.2')]), T('Unter 2.2')]),
  T('Haupt 3', [T('Unter 3.1')]),
  T('Haupt 4'),
  T('Haupt 5', [T('Unter 5.1'), T('Unter 5.2')]),
];

const sheets = STRUCTURES.map(([id, note]) => ({
  id: randomUUID(),
  class: 'sheet',
  title: `${id} (${note})`,
  rootTopic: {
    id: randomUUID(),
    class: 'topic',
    title: id,
    structureClass: P + id,
    ...(id.startsWith('grid') ? { extensions: [{ provider: P + 'extended-style', content: { 'grid-number-of-columns': '3' } }] } : {}),
    children: { attached: tree() },
  },
}));

const files = {
  'content.json': strToU8(JSON.stringify(sheets)),
  'metadata.json': strToU8(JSON.stringify({ dataStructureVersion: '3', creator: { name: 'Vana', version: '27.01.05089' }, layoutEngineVersion: '5' })),
  'manifest.json': strToU8(JSON.stringify({ 'file-entries': { 'content.json': {}, 'metadata.json': {} } })),
};
mkdirSync('samples', { recursive: true });
writeFileSync('samples/Strukturen-Test-2.xmind', zipSync(files));
console.log(`samples/Strukturen-Test-2.xmind: ${sheets.length} sheets`);
