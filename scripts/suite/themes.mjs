// Writes test/suite/themes.xmind: the same small map once per look — no theme, every built-in preset of the plugin (the
// XMind 27 colour themes among them; the file as XMind itself saves it is saved-by-xmind27.xmind), a theme with a skeleton
// of its own, an XMind 8 style theme ("$none$" fills), hand-drawn lines, tapered branches and a map without branch colours.
// Usage: node scripts/suite/themes.mjs
import { buildSync } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { id, resetIds, writeXmind } from './lib.mjs';

resetIds('themes');

// the theme lists live in the plugin's TypeScript sources: bundle them once to read them here
const dir = mkdtempSync(join(tmpdir(), 'mw-themes-'));
buildSync({ entryPoints: ['src/features/themes.ts'], bundle: true, format: 'esm', platform: 'node', outfile: join(dir, 'themes.mjs'), logLevel: 'error' });
const { THEME_PRESETS } = await import(pathToFileURL(join(dir, 'themes.mjs')).href);
rmSync(dir, { recursive: true, force: true });

const T = (title, extra = {}, kids = []) => ({ id: id(), title, ...extra, ...(kids.length ? { children: { attached: kids } } : {}) });
const map = (title) => ({
  class: 'topic',
  ...T(title, {}, [
    T('Haupt 1', {}, [T('Unter 1'), T('Unter 2', {}, [T('Enkel')])]),
    T('Haupt 2', {}, [T('Unter 1')]),
    T('Haupt 3'),
    T('Haupt 4', {}, [T('Unter 1'), T('Unter 2', {}, [T('Enkel')])]),
    T('Haupt 5', { markers: [{ markerId: 'priority-1' }] }),
  ]),
  structureClass: 'org.xmind.ui.map.unbalanced',
});
/** File form of a theme: roles as objects of `properties`, plus id / colorThemeId when set. */
const fileTheme = (th) => ({
  ...(th.id && { id: th.id }),
  ...(th.title && { title: th.title }),
  ...(th.colorThemeId && { colorThemeId: th.colorThemeId }),
  ...Object.fromEntries(Object.entries(th.roles).map(([k, v]) => [k, { id: id(), properties: v.properties }])),
});
const role = (p) => ({ id: id(), properties: p });
const sheets = [];
const withRel = (s) => {
  // a boundary, a summary and a relationship on every sheet, so each theme shows how it draws them
  const [h1, h2, , h4] = s.rootTopic.children.attached;
  h1.boundaries = [{ id: id(), range: '(0,1)', title: 'Rahmen' }];
  const sum = T('Zusammenfassung');
  h4.summaries = [{ id: id(), range: '(0,1)', topicId: sum.id }];
  h4.children.summary = [sum];
  s.relationships = [{ id: id(), end1Id: h2.id, end2Id: h4.id, title: 'Beziehung' }];
  return s;
};

sheets.push(withRel({ id: id(), class: 'sheet', title: 'Ohne Theme', rootTopic: map('Ohne Theme') }));
for (const p of THEME_PRESETS) {
  const label = p.labelDe ?? p.label;
  sheets.push(withRel({ id: id(), class: 'sheet', title: label, rootTopic: map(label), theme: fileTheme(p.theme) }));
}
// a theme with its own skeleton: shapes, line forms, fonts per role
sheets.push(withRel({
  id: id(), class: 'sheet', title: 'Eigenes Gerüst', rootTopic: map('Eigenes Gerüst'),
  theme: {
    map: role({ 'svg:fill': '#fbf7ef', 'multi-line-colors': '#2a9d8f #e9c46a #f4a261 #e76f51', 'color-list': '#2a9d8f #e9c46a #f4a261 #e76f51', 'line-tapered': 'none' }),
    centralTopic: role({ 'shape-class': 'org.xmind.topicShape.ellipserect', 'svg:fill': '#264653', 'fo:color': '#ffffff', 'fo:font-family': 'Georgia', 'fo:font-size': '30pt', 'line-class': 'org.xmind.branchConnection.bight', 'line-width': '4pt' }),
    mainTopic: role({ 'shape-class': 'org.xmind.topicShape.diamond', 'svg:fill': 'inherited', 'fo:color': '#1d1d1d', 'border-line-width': '0pt', 'line-class': 'org.xmind.branchConnection.fold', 'line-color': 'inherited' }),
    subTopic: role({ 'shape-class': 'org.xmind.topicShape.ellipse', 'svg:fill': '#ffffff', 'border-line-width': '1pt', 'border-line-color': 'inherited', 'fo:font-style': 'italic' }),
    boundary: role({ 'shape-class': 'org.xmind.boundaryShape.waves', 'line-color': '#264653', 'svg:fill': '#264653', 'line-pattern': 'dash-dot' }),
    summary: role({ 'shape-class': 'org.xmind.summaryShape.curly', 'line-color': '#264653' }),
    relationship: role({ 'shape-class': 'org.xmind.relationshipShape.angled', 'line-color': '#e76f51', 'arrow-end-class': 'org.xmind.arrowShape.diamond', 'line-pattern': 'dot' }),
  },
}));
// XMind 8 style: "$none$" for no fill, colours on the roles only, no branch colours
sheets.push(withRel({
  id: id(), class: 'sheet', title: 'XMind-8-Stil', rootTopic: map('XMind-8-Stil'),
  theme: {
    map: role({ 'svg:fill': '#ffffff' }),
    centralTopic: role({ 'svg:fill': '$none$', 'border-line-color': '#558ED5', 'border-line-width': '3pt', 'fo:color': '#17375E', 'shape-class': 'org.xmind.topicShape.roundedRect' }),
    mainTopic: role({ 'svg:fill': '$none$', 'border-line-color': '#558ED5', 'fo:color': '#17375E', 'line-color': '#558ED5' }),
    subTopic: role({ 'svg:fill': '$none$', 'fo:color': '#17375E', 'line-color': '#558ED5', 'shape-class': 'org.xmind.topicShape.underline' }),
  },
}));
// hand-drawn lines and fills, tapered branches
sheets.push(withRel({
  id: id(), class: 'sheet', title: 'Handgezeichnet und verjüngt', rootTopic: map('Handgezeichnet und verjüngt'),
  theme: {
    map: role({ 'svg:fill': '#fffdf6', 'multi-line-colors': '#3d5a80 #ee6c4d #98c1d9 #293241', 'color-list': '#3d5a80 #ee6c4d #98c1d9 #293241', 'line-tapered': 'tapered' }),
    centralTopic: role({ 'svg:fill': '#293241', 'fo:color': '#ffffff', 'fill-pattern': 'solid', 'border-line-pattern': 'handdrawn-solid', 'line-width': '6pt' }),
    mainTopic: role({ 'svg:fill': 'inherited', 'fill-pattern': 'crossing', 'border-line-pattern': 'handdrawn-solid', 'line-pattern': 'handdrawn-solid' }),
    subTopic: role({ 'shape-class': 'org.xmind.topicShape.underline', 'line-pattern': 'handdrawn-solid' }),
  },
}));
// dark map without branch colours
sheets.push(withRel({
  id: id(), class: 'sheet', title: 'Dunkel ohne Zweigfarben', rootTopic: map('Dunkel ohne Zweigfarben'),
  theme: {
    map: role({ 'svg:fill': '#1e1e2e', 'multi-line-colors': 'none', 'color-list': '#cdd6f4 #89b4fa #1e1e2e' }),
    centralTopic: role({ 'svg:fill': '#89b4fa', 'fo:color': '#1e1e2e', 'line-color': '#cdd6f4' }),
    mainTopic: role({ 'svg:fill': '#313244', 'fo:color': '#cdd6f4', 'border-line-width': '0pt' }),
    subTopic: role({ 'fo:color': '#cdd6f4' }),
  },
}));

writeXmind('themes', sheets);
