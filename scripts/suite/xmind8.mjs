// Writes test/suite/xmind8.xmind: a file in the old XMind 8 format (content.xml and styles.xml) with two sheets:
// markers, labels, notes, links, an image attachment, folded and floating topics, callouts, boundaries, summaries,
// relationships and styles (including "$none$" fills). Map Weaver opens it and saves it in the current JSON format.
// Usage: node scripts/suite/xmind8.mjs
import { png, resetIds, writeXmind } from './lib.mjs';

resetIds('xmind8');

const NS = 'xmlns="urn:xmind:xmap:xmlns:content:2.0" xmlns:fo="http://www.w3.org/1999/XSL/Format" xmlns:svg="http://www.w3.org/2000/svg" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:xlink="http://www.w3.org/1999/xlink"';
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
let n = 0;
const nid = () => `x8id${String(++n).padStart(4, '0')}`;

/** <topic> with optional parts; `kids` = { attached: [...], detached: [...], callout: [...], summary: [...] }. */
function topic(title, o = {}, kids = {}) {
  const id = o.id ?? nid();
  const attrs = [`id="${id}"`, o.structure && `structure-class="${o.structure}"`, o.folded && 'branch="folded"', o.styleId && `style-id="${o.styleId}"`, o.href && `xlink:href="${esc(o.href)}"`].filter(Boolean).join(' ');
  let x = `<topic ${attrs}><title>${esc(title)}</title>`;
  if (o.position) x += `<position svg:x="${o.position.x}" svg:y="${o.position.y}"/>`;
  if (o.image) x += `<xhtml:img xhtml:src="${o.image}" svg:width="60" svg:height="40"/>`;
  if (o.markers) x += `<marker-refs>${o.markers.map((m) => `<marker-ref marker-id="${m}"/>`).join('')}</marker-refs>`;
  if (o.labels) x += `<labels>${o.labels.map((l) => `<label>${esc(l)}</label>`).join('')}</labels>`;
  if (o.note) x += `<notes><plain>${esc(o.note)}</plain><html><xhtml:p>${esc(o.note)}</xhtml:p></html></notes>`;
  const groups = Object.entries(kids).filter(([, v]) => v.length);
  if (groups.length) x += `<children>${groups.map(([type, v]) => `<topics type="${type}">${v.join('')}</topics>`).join('')}</children>`;
  if (o.boundaries) x += `<boundaries>${o.boundaries.map((b) => `<boundary id="${nid()}" range="${b.range}"${b.styleId ? ` style-id="${b.styleId}"` : ''}>${b.title ? `<title>${esc(b.title)}</title>` : ''}</boundary>`).join('')}</boundaries>`;
  if (o.summaries) x += `<summaries>${o.summaries.map((s) => `<summary id="${nid()}" range="${s.range}" topic-id="${s.topicId}"/>`).join('')}</summaries>`;
  return { xml: `${x}</topic>`, id };
}

const sumTopic = topic('Zusammenfassung');
const target = topic('Ziel der Beziehung');
const h1 = topic('Hauptthema mit Markern', { markers: ['priority-1', 'flag-red', 'task-half'], labels: ['Label A', 'Label B'], note: 'Eine Notiz aus XMind 8', styleId: 'st-main', summaries: [{ range: '(0,1)', topicId: sumTopic.id }], boundaries: [{ range: '(0,1)', title: 'Rahmen', styleId: 'st-boundary' }] }, {
  attached: [topic('Unter 1').xml, topic('Unter 2', { href: 'https://www.xmind.net' }).xml],
  summary: [sumTopic.xml],
});
const h2 = topic('Eingeklappt', { folded: true }, { attached: [topic('versteckt').xml] });
const h3 = topic('Mit Bild', { image: 'xap:attachments/bild.png' });
const h4 = topic('Mit Sprechblase', {}, { callout: [topic('Sprechblase').xml] });
const free = topic('Freies Thema', { position: { x: 300, y: -200 } }, { attached: [target.xml] });
const root = topic('XMind 8 Karte', { structure: 'org.xmind.ui.map.clockwise', styleId: 'st-central' }, { attached: [h1.xml, h2.xml, h3.xml, h4.xml], detached: [free.xml] });

const s2root = topic('Zweites Blatt', { structure: 'org.xmind.ui.logic.right' }, { attached: [topic('a').xml, topic('b', {}, { attached: [topic('b1').xml] }).xml] });

const content = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<xmap-content ${NS} modified-by="Map Weaver" timestamp="1767225600000" version="2.0">
<sheet id="x8sheet1" style-id="st-sheet"><title>Blatt 1</title>${root.xml}<relationships><relationship id="${nid()}" end1="${h4.id}" end2="${target.id}" style-id="st-rel"><title>Beziehung</title></relationship></relationships></sheet>
<sheet id="x8sheet2"><title>Blatt 2</title>${s2root.xml}</sheet>
</xmap-content>`;

const styles = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<xmap-styles xmlns="urn:xmind:xmap:xmlns:style:2.0" xmlns:fo="http://www.w3.org/1999/XSL/Format" xmlns:svg="http://www.w3.org/2000/svg" version="2.0">
<styles>
<style id="st-sheet" type="map"><map-properties svg:fill="#FFFEF5"/></style>
<style id="st-central" type="topic"><topic-properties svg:fill="#17375E" fo:color="#FFFFFF" shape-class="org.xmind.topicShape.roundedRect" line-class="org.xmind.branchConnection.curve"/></style>
<style id="st-main" type="topic"><topic-properties svg:fill="$none$" border-line-color="#558ED5" border-line-width="2pt" fo:font-weight="bold"/></style>
<style id="st-boundary" type="boundary"><boundary-properties svg:fill="#558ED5" line-color="#558ED5" line-pattern="dash"/></style>
<style id="st-rel" type="relationship"><relationship-properties line-color="#C0504D" arrow-end-class="org.xmind.arrowShape.triangle"/></style>
</styles>
</xmap-styles>`;

const manifest = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<manifest xmlns="urn:xmind:xmap:xmlns:manifest:1.0"><file-entry full-path="content.xml" media-type="text/xml"/><file-entry full-path="styles.xml" media-type="text/xml"/><file-entry full-path="META-INF/" media-type=""/><file-entry full-path="META-INF/manifest.xml" media-type="text/xml"/><file-entry full-path="attachments/bild.png" media-type="image/png"/></manifest>`;

const bild = png(60, 40, [120, 200, 120]);

writeXmind('xmind8', undefined, { entries: { 'content.xml': content, 'styles.xml': styles, 'META-INF/manifest.xml': manifest, 'attachments/bild.png': bild } });
