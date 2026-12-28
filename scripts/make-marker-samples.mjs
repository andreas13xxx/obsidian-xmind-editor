// Writes samples/Marker-Test.xmind: one sheet per marker group (a topic per marker, title = marker id), plus sheets for
// several markers on one topic, markers on every topic level, and tasks. Open it in XMind and take screenshots.
// Usage: node scripts/make-marker-samples.mjs
import { zipSync, strToU8 } from 'fflate';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const md = readFileSync('docs/MARKERS.md', 'utf8');
const groups = [...md.matchAll(/^## (\w+) \((\d+)\)\n\n(.+)$/gm)].map((m) => ({
  name: m[1],
  ids: [...m[3].matchAll(/`([^`]+)`/g)].map((x) => x[1]),
}));

const T = (title, extra = {}, kids = []) => ({
  id: randomUUID(),
  title,
  ...extra,
  ...(kids.length ? { children: { attached: kids } } : {}),
});
const M = (...ids) => ({ markers: ids.map((markerId) => ({ markerId })) });
const task = (status) => ({ extensions: [{ provider: 'org.xmind.ui.task', content: { status } }] });
const sheet = (title, root) => ({ id: randomUUID(), class: 'sheet', title, rootTopic: { id: randomUUID(), class: 'topic', ...root, structureClass: 'org.xmind.ui.logic.right' } });

const sheets = [];
for (const g of groups) {
  // 12 markers per column block keeps the pictures readable
  sheets.push(sheet(`${g.name} (${g.ids.length})`, T(g.name, {}, g.ids.map((id) => T(id, M(id))))));
}
sheets.push(
  sheet('Mehrere Marker an einem Thema', T('Mehrere Marker', {}, [
    T('zwei', M('priority-1', 'flag-red')),
    T('drei', M('priority-2', 'star-green', 'smiley-smile')),
    T('fuenf', M('priority-3', 'flag-blue', 'task-half', 'symbol-idea', 'people-red')),
    T('Marker an langem Titel, der umbrechen muss, weil er so lang ist, dass er nicht in eine Zeile passt', M('priority-1', 'flag-red')),
    T('Marker an Zentralthema und Unterthema', M('symbol-info'), [T('Unter mit Marker', M('symbol-attention'), [T('Enkel mit Marker', M('symbol-question'))])]),
  ])),
  sheet('Task-Marker (Fortschritt)', T('Fortschritt', {}, ['task-start', 'task-oct', 'task-quarter', 'task-3oct', 'task-half', 'task-3quar', 'task-5oct', 'task-7oct', 'task-done'].map((id) => T(id, M(id))))),
  sheet('Aufgaben (Status)', T('Aufgaben', {}, [
    T('status todo', task('todo')),
    T('status done', task('done')),
    T('todo mit Marker', { ...task('todo'), ...M('priority-1') }),
    T('done mit Marker', { ...task('done'), ...M('flag-red') }),
    T('todo, Unterthemen', task('todo'), [T('Unter todo', task('todo')), T('Unter done', task('done'))]),
  ])),
);

const files = {
  'content.json': strToU8(JSON.stringify(sheets)),
  'metadata.json': strToU8(JSON.stringify({ dataStructureVersion: '3', creator: { name: 'Vana', version: '27.01.05089' }, layoutEngineVersion: '5' })),
  'manifest.json': strToU8(JSON.stringify({ 'file-entries': { 'content.json': {}, 'metadata.json': {} } })),
};
mkdirSync('samples', { recursive: true });
writeFileSync('samples/Marker-Test.xmind', zipSync(files));
console.log(`samples/Marker-Test.xmind: ${sheets.length} sheets (${groups.length} marker groups)`);
