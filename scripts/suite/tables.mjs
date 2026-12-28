// Writes test/suite/tables.xmind: the table-like structures in detail — spreadsheets with named and label-only columns,
// tree tables with every title side and deep rows, grids with and without a column count, cell styles, floating
// labels and bars on a grid, and tables used as a branch of a map.
// Usage: node scripts/suite/tables.mjs
import { id, resetIds, writeXmind } from './lib.mjs';

resetIds('tables');

const T = (title, extra = {}, kids = []) => ({ id: id(), title, ...extra, ...(kids.length ? { children: { attached: kids } } : {}) });
const sheet = (title, root, structure) => ({ id: id(), class: 'sheet', title, rootTopic: { class: 'topic', ...root, structureClass: structure } });
const ext = (provider, content) => ({ provider, content });
const P = 'org.xmind.ui.';
const columns = (names) => ext(`${P}spreadsheet`, [{ name: 'columns', content: names.map((n) => ({ name: 'column', content: n })) }]);
const cell = (title, col, kids = []) => T(title, { labels: [col] }, kids);
const sheets = [];

// ---- spreadsheet
sheets.push(sheet('Tabelle mit benannten Spalten', T('Wochenplan', { extensions: [columns(['Montag', 'Dienstag', 'Mittwoch'])] }, [
  T('Morgens', {}, [cell('Sport', 'Montag'), cell('Lesen', 'Mittwoch')]),
  T('Mittags', {}, [cell('Essen', 'Montag'), cell('Essen', 'Dienstag'), cell('Essen', 'Mittwoch')]),
  T('Abends', {}, [cell('Kino', 'Dienstag', [T('Film A'), T('Film B')])]),
  T('Leere Zeile'),
]), `${P}spreadsheet`));
sheets.push(sheet('Tabelle nur mit Labels', T('Labels als Spalten', {}, [
  T('Zeile 1', {}, [cell('a', 'Spalte X'), cell('b', 'Spalte Y')]),
  T('Zeile 2', {}, [cell('c', 'Spalte Y'), cell('ein langer Zelltext, der umbrechen muss', 'Spalte Z')]),
]), `${P}spreadsheet`));
sheets.push(sheet('Tabelle ohne Spalten', T('Ohne Spalten', {}, [T('Zeile 1', {}, [T('a'), T('b')]), T('Zeile 2')]), `${P}spreadsheet`));

// ---- tree tables, all title sides, deep and uneven rows
const rows = () => [
  T('Bereich A', {}, [T('Teil A1', {}, [T('Detail 1'), T('Detail 2')]), T('Teil A2')]),
  T('Bereich B', { customWidth: 160 }, [T('Teil B1 mit einem langen Text, der in der Zelle umbricht')]),
  T('Bereich C'),
  T('Bereich D', {}, [T('Teil D1', {}, [T('Tief 1', {}, [T('Tiefer')])])]),
];
for (const s of ['treetable', 'treetable.toptitle', 'treetable.righttitle', 'treetable.bottomtitle']) sheets.push(sheet(s, T(s, {}, rows()), `${P}${s}`));

// ---- grids
const gridStyle = (o) => ext(`${P}extended-style`, o);
sheets.push(sheet('Raster ohne Spaltenzahl', T('Raster', {}, Array.from({ length: 7 }, (_, i) => T(`Zelle ${i + 1}`, {}, i === 2 ? [T('Unter'), T('Unter 2', {}, [T('Enkel')])] : []))), `${P}grid`));
sheets.push(sheet('Raster mit Zellstilen', T('Raster 4 Spalten', { extensions: [gridStyle({ 'grid-number-of-columns': '4', 'grid-cell-border-line-width': '1pt', 'grid-cell-border-line-pattern': 'dash' })] },
  Array.from({ length: 8 }, (_, i) => T(i % 3 ? `Zelle ${i + 1}` : '', { extensions: [gridStyle({ 'grid-cell-content-align': i % 2 ? 'center' : 'top-left', 'grid-cell-fill-pattern': i % 4 ? 'none' : 'solid' })] }))), `${P}grid`));
{
  const root = T('Zeitplan', { customWidth: 600, extensions: [gridStyle({ 'grid-number-of-columns': '3' })] }, Array.from({ length: 6 }, () => T('', { extensions: [gridStyle({ 'grid-cell-content-align': 'center', 'grid-cell-fill-pattern': 'none' })] })));
  root.children.detached = [
    T('Jan', { position: { x: -200, y: 230 }, customWidth: 100 }),
    T('Feb', { position: { x: 0, y: 230 }, customWidth: 100 }),
    T('Mär', { position: { x: 200, y: 230 }, customWidth: 100 }),
    T('Planung', { position: { x: -100, y: 90 }, customWidth: 380, style: { id: id(), properties: { 'svg:fill': '#1F3C88', 'fo:color': '#ffffff', 'fill-pattern': 'solid' } } }),
    T('Umsetzung', { position: { x: 100, y: 170 }, customWidth: 380, style: { id: id(), properties: { 'svg:fill': '#E46D57', 'fill-pattern': 'solid' } } }),
  ];
  sheets.push(sheet('Raster mit Balken', root, `${P}grid`));
}
sheets.push(sheet('Brainstorming', T('Ideen', { extensions: [gridStyle({ 'grid-number-of-columns': '2' })] }, [
  T('Gruppe 1', {}, [T('Idee a'), T('Idee b'), T('Idee c'), T('Idee d')]),
  T('Gruppe 2', {}, [T('Idee mit Unterpunkten', {}, [T('x'), T('y')])]),
  T('Leere Gruppe'),
]), `${P}grid.brainstorming.root`));

// ---- tables as a branch of a map, and a map inside a table cell
sheets.push(sheet('Tabellen als Zweig', T('Karte mit Tabellen', {}, [
  T('Zeitplan', { structureClass: `${P}treetable.toptitle` }, [T('Mo', {}, [T('9:00'), T('10:00')]), T('Di', {}, [T('9:00')])]),
  T('Liste', { structureClass: `${P}spreadsheet`, extensions: [columns(['A', 'B'])] }, [T('1', {}, [cell('x', 'A'), cell('y', 'B')])]),
  T('Normaler Zweig', {}, [T('a'), T('b')]),
  T('Raster', { structureClass: `${P}grid` }, [T('1'), T('2'), T('3'), T('4')]),
]), `${P}map.unbalanced`));

writeXmind('tables', sheets);
