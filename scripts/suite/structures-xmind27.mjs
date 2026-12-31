// Writes test/suite/structures-xmind27.xmind: one sheet per structure id, all with the same small tree,
// so each one can be opened in XMind and photographed. Usage: node scripts/suite/structures-xmind27.mjs
import { id as randomUUID, resetIds, writeXmind } from './lib.mjs';

resetIds('structures-xmind27');

const P = 'org.xmind.ui.';
// [id, note]. "guess" = id not seen in any real file yet; XMind may ignore it, which is also a useful answer.
const STRUCTURES = [
  ['logic-chart.right', 'Alias von logic.right?'],
  ['logic-chart.left', 'Alias von logic.left?'],
  ['timeline.horizontal.up', 'versteckt, gezeichnet wie map.unbalanced'],
  ['timeline.horizontal.down', 'versteckt, gezeichnet wie map.unbalanced'],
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
  ['map.unbalanced.symmetric', 'versteckt, gezeichnet wie map.clockwise'],
  ['map.floating', 'versteckt, gezeichnet wie map.clockwise'],
  ['map.floating.clockwise', 'versteckt, gezeichnet wie map.clockwise'],
  ['map.floating.anticlockwise', 'versteckt, gezeichnet wie map.clockwise'],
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

writeXmind('structures-xmind27', sheets);
