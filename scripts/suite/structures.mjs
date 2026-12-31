// Writes test/suite/structures.xmind: one sheet per structure id, all with the same small tree,
// so each one can be opened in XMind and photographed. Usage: node scripts/suite/structures.mjs
import { id as randomUUID, resetIds, writeXmind } from './lib.mjs';

resetIds('structures');

const P = 'org.xmind.ui.';
// [id, note]. "guess" = id not seen in any real file yet; XMind may ignore it, which is also a useful answer.
const STRUCTURES = [
  ['map.unbalanced', 'Referenz'],
  ['map', 'versteckt, gezeichnet wie map.clockwise'],
  ['map.clockwise', 'Referenz'],
  ['map.anticlockwise', 'versteckt, gezeichnet wie map.clockwise'],
  ['logic.right', 'versteckt, gezeichnet wie logic-chart.right'],
  ['logic.left', 'versteckt, gezeichnet wie logic-chart.left'],
  ['org-chart.down', 'Referenz'],
  ['org-chart.up', 'nur 1 Datei'],
  ['tree.right', 'Referenz'],
  ['tree.left', 'Referenz'],
  ['brace.right', 'Referenz'],
  ['brace.left', 'nur geraten'],
  ['fishbone.rightHeaded', 'nur 1 Datei'],
  ['fishbone.leftHeaded', 'nur geraten'],
  ['timeline.sided.horizontal', 'nur 1 Datei (fehlt im Testordner)'],
  ['timeline.horizontal', 'XMind kennt sie'],
  ['timeline.vertical', 'nur 1 Datei'],
  ['timeline.through.vertical', 'Referenz'],
  ['spreadsheet', 'Referenz'],
  ['treetable', 'Referenz'],
  ['treetable.toptitle', 'Referenz'],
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
    children: { attached: tree() },
  },
}));

writeXmind('structures', sheets);
