// @vitest-environment jsdom
import { strToU8, zipSync, unzipSync, strFromU8 } from 'fflate';
import { expect, it } from 'vitest';
import { readWorkbook, writeWorkbook, XmindFormatError } from '../../src/format';

const NS =
  'xmlns="urn:xmind:xmap:xmlns:content:2.0" xmlns:fo="http://www.w3.org/1999/XSL/Format" ' +
  'xmlns:svg="http://www.w3.org/2000/svg" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:xlink="http://www.w3.org/1999/xlink"';

const CONTENT = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<xmap-content ${NS} version="2.0"><sheet id="s1"><topic id="root" structure-class="org.xmind.ui.map.clockwise" style-id="st1">
<title>Central</title>
<children><topics type="attached">
  <topic id="a" branch="folded" xlink:href="https://example.org"><title>A</title>
    <marker-refs><marker-ref marker-id="priority-1"/></marker-refs>
    <labels><label>one</label><label>two</label></labels>
    <notes><plain>plain note</plain><html><xhtml:p>plain note</xhtml:p></html></notes>
    <xhtml:img xhtml:src="xap:attachments/pic.png" svg:width="10" svg:height="20"/>
    <children><topics type="attached"><topic id="a1"><title>A1</title></topic><topic id="a2"><title>A2</title></topic></topics>
      <topics type="summary"><topic id="sum"><title>Sum</title></topic></topics></children>
    <boundaries><boundary id="b1" range="(0,1)"><title>Bound</title></boundary><boundary id="b2" range="master"/></boundaries>
    <summaries><summary id="sm1" range="(0,1)" topic-id="sum"/></summaries>
  </topic>
  <topic id="b"><title>B</title></topic>
</topics>
<topics type="detached"><topic id="f"><title>Floating</title><position svg:x="5" svg:y="-7"/></topic></topics></children></topic>
<relationships><relationship id="r1" end1="a" end2="b"><title>rel</title></relationship></relationships>
<title>Sheet 1</title></sheet></xmap-content>`;

const STYLES = `<?xml version="1.0" encoding="UTF-8"?><xmap-styles ${NS}><styles>
<style id="st1" name="x" type="topic"><topic-properties fo:font-size="20pt" svg:fill="#ff0000" shape-class="org.xmind.topicShape.ellipse"/></style></styles></xmap-styles>`;

function legacyZip(content = CONTENT): Uint8Array {
  return zipSync({
    'content.xml': strToU8(content),
    'styles.xml': strToU8(STYLES),
    'meta.xml': strToU8('<meta/>'),
    'META-INF/manifest.xml': strToU8('<manifest/>'),
    'attachments/pic.png': new Uint8Array([1, 2, 3]),
  });
}

it('imports XMind 8 XML', () => {
  const wb = readWorkbook(legacyZip());
  expect(wb.sourceFormat).toBe('xmind-legacy-xml');
  const s = wb.sheets[0]!;
  expect(s.title).toBe('Sheet 1');
  const r = s.rootTopic;
  expect(r.title).toBe('Central');
  expect(r.structureClass).toBe('org.xmind.ui.map.clockwise');
  expect(r.style?.properties).toMatchObject({ 'fo:font-size': '20pt', 'svg:fill': '#ff0000' });
  expect(r.children.attached.map((t) => t.title)).toEqual(['A', 'B']);
  const a = r.children.attached[0]!;
  expect(a.folded).toBe(true);
  expect(a.href).toBe('https://example.org');
  expect(a.markers[0]?.markerId).toBe('priority-1');
  expect(a.labels).toEqual(['one', 'two']);
  expect(a.notes?.plain).toBe('plain note');
  expect(a.image).toMatchObject({ src: 'xap:resources/pic.png', width: 10, height: 20 });
  expect(a.children.attached.map((t) => t.title)).toEqual(['A1', 'A2']);
  expect(a.children.summary[0]?.id).toBe('sum');
  expect(a.boundaries.map((b) => b.range)).toEqual([{ start: 0, end: 1 }, 'master']);
  expect(a.boundaries[0]?.title).toBe('Bound');
  expect(a.summaries[0]).toMatchObject({ topicId: 'sum', range: { start: 0, end: 1 } });
  expect(r.children.detached[0]?.position).toEqual({ x: 5, y: -7 });
  expect(s.relationships[0]).toMatchObject({ end1Id: 'a', end2Id: 'b', title: 'rel' });
  expect([...wb.attachments.keys()]).toEqual(['resources/pic.png']);
});

it('saves legacy as JSON and re-reads it', () => {
  const out = writeWorkbook(readWorkbook(legacyZip()));
  const names = Object.keys(unzipSync(out));
  expect(names).toContain('content.json');
  expect(names).not.toContain('content.xml');
  const re = readWorkbook(out);
  expect(re.sourceFormat).toBe('xmind-json');
  expect(re.sheets[0]!.rootTopic.children.attached[0]!.title).toBe('A');
  expect(strFromU8(unzipSync(out)['manifest.json']!)).toContain('resources/pic.png');
});

it('rejects XML that is not an xmap', () => {
  expect(() => readWorkbook(legacyZip('<foo/>'))).toThrow(XmindFormatError);
  expect(() => readWorkbook(legacyZip('<a><b></a>'))).toThrow(/not valid XML/);
});
