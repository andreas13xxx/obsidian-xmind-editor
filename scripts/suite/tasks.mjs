// Writes test/suite/tasks.xmind: planned tasks for XMind 27's Gantt chart (menu "Gantt chart", opens in its own window).
// The field names come from XMind 27 itself (a project template in its app, extension `org.xmind.ui.task`): `start` and
// `due` in ms since 1970 (local midnight and the last ms of the local day), `duration` in ms, `progress` 0 to 1, `priority` a number, `creator`, `assignees`
// (member ids), `dependencies` [{ type: FS | SS | FF | SF, id }], `lockDuration`. What XMind does with each value is a
// guess to check: open the file in XMind 27, then the Gantt chart, and compare it with the sheet titles.
// Usage: node scripts/suite/tasks.mjs
import { id, resetIds, writeXmind } from './lib.mjs';

resetIds('tasks');

const DAY = 86400000;
// midnight in Berlin, as XMind writes the dates of an author there (it stores local midnight and the last ms of the
// local day); a fixed offset keeps the file the same on every machine (April to October is summer time)
const D = (iso) => Date.parse(`${iso}T00:00:00${Number(iso.slice(5, 7)) >= 4 && Number(iso.slice(5, 7)) <= 10 ? '+02:00' : '+01:00'}`);
/** A task from `from` for `days` days (due is the last millisecond of the last day, as XMind writes it; a milestone of 0 days ends where it starts). */
const task = (from, days, more = {}) => ({ provider: 'org.xmind.ui.task', content: { priority: 2, start: D(from), due: days ? D(from) + days * DAY - 1 : D(from), duration: days * DAY, progress: 0, dependencies: [], ...more } });
const T = (title, extensions, kids = []) => ({ id: id(), title, ...(extensions && { extensions: [extensions] }), ...(kids.length ? { children: { attached: kids } } : {}) });
const sheet = (title, root, structure = 'org.xmind.ui.logic.right') => ({ id: id(), class: 'sheet', title, rootTopic: { class: 'topic', ...root, structureClass: structure } });
const dep = (type, t) => ({ type, id: t.id });
const sheets = [];

// ---- 1. a small project: phases (summary tasks) with tasks and FS dependencies
{
  const a1 = T('Anforderungen sammeln', task('2027-02-01', 3));
  const a2 = T('Konzept schreiben', task('2027-02-04', 2, { dependencies: [] }));
  a2.extensions[0].content.dependencies = [dep('FS', a1)];
  const b1 = T('Prototyp bauen', task('2027-02-08', 5, { progress: 0.5 }));
  b1.extensions[0].content.dependencies = [dep('FS', a2)];
  const b2 = T('Testen', task('2027-02-15', 3, { progress: 0 }));
  b2.extensions[0].content.dependencies = [dep('FS', b1)];
  const c1 = T('Start (Meilenstein, Dauer 0)', task('2027-02-18', 0));
  c1.extensions[0].content.dependencies = [dep('FS', b2)];
  sheets.push(sheet('1 Projekt mit Phasen und FS-Abhängigkeiten', T('Projekt', task('2027-02-01', 18), [
    T('Phase Planung', task('2027-02-01', 5), [a1, a2]),
    T('Phase Bau', task('2027-02-08', 10), [b1, b2]),
    T('Phase Abschluss', task('2027-02-18', 1), [c1]),
  ])));
}

// ---- 2. every dependency type
{
  const base = T('Basis', task('2027-03-01', 4));
  const ts = ['FS', 'SS', 'FF', 'SF'].map((t, i) => {
    const x = T(`${t}: ${['Ende -> Anfang', 'Anfang -> Anfang', 'Ende -> Ende', 'Anfang -> Ende'][i]}`, task('2027-03-05', 3));
    x.extensions[0].content.dependencies = [dep(t, base)];
    return x;
  });
  const two = T('Zwei Vorgänger', task('2027-03-10', 2));
  two.extensions[0].content.dependencies = [dep('FS', ts[0]), dep('FS', ts[1])];
  sheets.push(sheet('2 Alle Abhängigkeitsarten', T('Abhängigkeiten', undefined, [base, ...ts, two])));
}

// ---- 3. progress, priority, assignees, creator, lock
sheets.push(sheet('3 Fortschritt, Priorität, Personen', T('Felder', undefined, [
  ...[0, 0.25, 0.5, 0.75, 1].map((p, i) => T(`Fortschritt ${p * 100} %`, task('2027-04-01', 5, { progress: p, priority: 1 + i }))),
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((p) => T(`Priorität ${p}`, task('2027-04-08', 2, { priority: p }))),
  T('Mit Person', task('2027-04-12', 3, { assignees: ['member-anna'], creator: 'member-anna' })),
  T('Mit zwei Personen', task('2027-04-12', 3, { assignees: ['member-anna', 'member-ben'], creator: 'member-ben' })),
  T('Dauer gesperrt', task('2027-04-15', 4, { lockDuration: true })),
  T('Dauer frei', task('2027-04-15', 4, { lockDuration: false })),
])));

// ---- 4. odd cases
sheets.push(sheet('4 Sonderfälle', T('Sonderfälle', undefined, [
  T('Nur Start', { provider: 'org.xmind.ui.task', content: { start: D('2027-05-03'), progress: 0, priority: 2, dependencies: [] } }),
  T('Nur Ende', { provider: 'org.xmind.ui.task', content: { due: D('2027-05-07') - 1, progress: 0, priority: 2, dependencies: [] } }),
  T('Über das Wochenende (Fr bis Di)', task('2027-05-07', 5)),
  T('Ein Monat', task('2027-05-01', 31)),
  // XMind 27 counts whole working days: a duration under one day makes it refuse the file ("Days must be non-negative")
  T('Ein Tag', task('2027-05-10', 1)),
  T('Aufgabe ohne Datum (Status offen)', { provider: 'org.xmind.ui.task', content: { status: 'todo' } }),
  T('Erledigt mit Datum', task('2027-05-03', 2, { progress: 1, status: 'done' })),
  T('Keine Aufgabe'),
])));

// ---- 5. tasks on a map and in a tree, with markers and notes
sheets.push(sheet('5 Aufgaben auf einer Karte', T('Karte', task('2027-06-01', 10), [
  T('Haupt 1', task('2027-06-01', 4), [T('Unter 1', task('2027-06-01', 2)), T('Unter 2', task('2027-06-03', 2))]),
  { ...T('Haupt 2 mit Marker', task('2027-06-05', 3)), markers: [{ markerId: 'priority-1' }, { markerId: 'task-half' }] },
  { ...T('Haupt 3 mit Notiz', task('2027-06-08', 3)), notes: { plain: { content: 'Eine Notiz an einer Aufgabe' } } },
]), 'org.xmind.ui.map.unbalanced'));

writeXmind('tasks', sheets);
