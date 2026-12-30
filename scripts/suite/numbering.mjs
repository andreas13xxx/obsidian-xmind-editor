// Writes test/suite/numbering.xmind: numbering as XMind 27 stores it (extension org.xmind.ui.numbering with a `pattern`
// and `tiered`), one sheet per case — the four patterns, tiered numbers over three levels, mixed patterns, a long list
// (letters past z, big roman numbers) and numbering on only some topics.
// Usage: node scripts/suite/numbering.mjs
import { id, resetIds, writeXmind } from './lib.mjs';

resetIds('numbering');

const T = (title, extra = {}, kids = []) => ({ id: id(), title, ...extra, children: { ...(extra.children ?? {}), ...(kids.length ? { attached: kids } : {}) } });
const sheet = (title, root, structure = 'org.xmind.ui.logic.right') => ({ id: id(), class: 'sheet', title, rootTopic: { class: 'topic', ...root, structureClass: structure } });
const num = (pattern, tiered) => ({ extensions: [{ provider: 'org.xmind.ui.numbering', content: { pattern, tiered } }] });
const PATTERNS = ['numeral-arabic', 'alphabet-lowercase', 'alphabet-uppercase', 'numeral-roman'];
const items = (n, pattern, tiered, kids = () => []) => Array.from({ length: n }, (_, i) => T(`Punkt ${i + 1}`, num(pattern, tiered), kids(i)));
const sheets = [];

// ---- the four patterns, not tiered
sheets.push(sheet('Die vier Formate', T('Die vier Formate', {}, PATTERNS.map((p) => T(p, {}, items(3, p, false))))));

// ---- tiered: 1. / 1.1. / 1.1.1.
{
  const level3 = (p) => () => items(2, p, true);
  const level2 = (p) => () => items(2, p, true, level3(p));
  sheets.push(sheet('Verschachtelt', T('Verschachtelt', {}, [
    T('Drei Ebenen, arabisch', {}, items(2, 'numeral-arabic', false, level2('numeral-arabic'))),
    T('Drei Ebenen, römisch', {}, items(2, 'numeral-roman', false, level2('numeral-roman'))),
  ])));
}

// ---- mixed patterns on the levels
sheets.push(sheet('Gemischte Formate', T('Gemischte Formate', {}, [
  T('Kapitel', {}, items(2, 'numeral-roman', false, () => items(3, 'alphabet-uppercase', false, () => items(2, 'numeral-arabic', false)))),
  T('Kapitel, verschachtelt', {}, items(2, 'numeral-roman', false, () => items(3, 'alphabet-lowercase', true))),
])));

// ---- a long list: letters past z, big roman numbers
sheets.push(sheet('Lange Listen', T('Lange Listen', {}, [
  T('Buchstaben', {}, items(30, 'alphabet-lowercase', false)),
  T('Römisch', {}, items(20, 'numeral-roman', false)),
])));

// ---- numbering on some topics only
sheets.push(sheet('Teilweise nummeriert', T('Teilweise nummeriert', {}, [
  T('Nur die Mitte', {}, [T('ohne'), T('mit 1', num('numeral-arabic', false)), T('mit 2', num('numeral-arabic', false)), T('ohne')]),
  T('Ohne Nummern', {}, [T('a'), T('b'), T('c')]),
])));

// ---- other structures
sheets.push(sheet('Andere Strukturen', T('Andere Strukturen', {}, items(4, 'numeral-arabic', false, () => [T('Unterpunkt')])), 'org.xmind.ui.map.clockwise'));
sheets.push(sheet('Organigramm', T('Organigramm', {}, items(4, 'alphabet-uppercase', false)), 'org.xmind.ui.org-chart.down'));

writeXmind('numbering', sheets);
