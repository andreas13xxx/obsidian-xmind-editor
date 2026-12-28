import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createEmptyWorkbook, readWorkbook, writeWorkbook, XmindFormatError } from '../../src/format';
import { createTopic } from '../../src/model/types';
import { describeEachFixture, hasFixtures } from '../helpers/fixtures';

const FIXTURES = ['KI', 'Mediation', 'Zeitmanagement', 'Technologiekonferenz', 'Flatwhite-Samples'];
const load = (n: string) => new Uint8Array(readFileSync(`test/fixtures/${n}.xmind`));
const files = (b: Uint8Array) =>
  Object.fromEntries(Object.entries(unzipSync(b)).filter(([k]) => !k.endsWith('/')));
const json = (b: Uint8Array, name: string) => JSON.parse(strFromU8(files(b)[name]!));

describeEachFixture(FIXTURES, 'round trip %s', (name) => {
  const src = load(name);
  const wb = readWorkbook(src);
  const out = writeWorkbook(wb);

  it('content.json is deep-equal', () => {
    expect(json(out, 'content.json')).toEqual(json(src, 'content.json'));
  });
  it('metadata.json is deep-equal', () => {
    expect(json(out, 'metadata.json')).toEqual(json(src, 'metadata.json'));
  });
  it('attachments are byte-equal and manifest lists them', () => {
    const a = files(src);
    const b = files(out);
    for (const [k, v] of Object.entries(a)) {
      if (k === 'content.json' || k === 'metadata.json' || k === 'manifest.json') continue;
      expect(b[k], k).toBeDefined();
      expect(Buffer.from(b[k]!).equals(Buffer.from(v)), k).toBe(true);
    }
    expect(Object.keys(b).sort()).toEqual(Object.keys(a).sort());
    expect(json(out, 'manifest.json')).toEqual(json(src, 'manifest.json'));
  });
  it('detects the format', () => {
    expect(wb.sourceFormat).toBe('xmind-json');
    expect(wb.dataStructureVersion).toBe('3');
  });
});

it.skipIf(!hasFixtures('KI'))('maps fields into the model', () => {
  const wb = readWorkbook(load('KI'));
  const all: string[] = [];
  const walk = (t: import('../../src/model/types').Topic) => {
    all.push(t.title);
    Object.values(t.children).forEach((l) => (Array.isArray(l) ? l.forEach(walk) : null));
  };
  wb.sheets.forEach((s) => walk(s.rootTopic));
  expect(all.length).toBeGreaterThan(20);
  const z = readWorkbook(load('Zeitmanagement'));
  expect(JSON.stringify(z.sheets)).toContain('"folded":true');
  const m = readWorkbook(load('Mediation'));
  expect(m.sheets[0]!.theme?.skeletonThemeId).toBeTruthy();
  expect(m.sheets[0]!.theme?.roles.centralTopic?.properties['fo:font-size']).toBe('30pt');
  expect(m.activeSheetId).toBe('b7189136-9613-4990-8ae5-0913342ca70f');
});

it.skipIf(!hasFixtures('Mediation'))('edit: change title and add a child', () => {
  const wb = readWorkbook(load('Mediation'));
  const root = wb.sheets[0]!.rootTopic;
  root.title = 'Changed';
  const child = createTopic('New child');
  root.children.attached.push(child);
  const re = readWorkbook(writeWorkbook(wb));
  const r = re.sheets[0]!.rootTopic;
  expect(r.title).toBe('Changed');
  expect(r.children.attached.at(-1)?.title).toBe('New child');
  expect(r.children.attached.at(-1)?.id).toBe(child.id);
  expect(r.children.attached.length).toBe(root.children.attached.length);
});

describe('createEmptyWorkbook', () => {
  it('writes and re-reads', () => {
    const wb = createEmptyWorkbook('Hello');
    const re = readWorkbook(writeWorkbook(wb));
    expect(re.sheets).toHaveLength(1);
    expect(re.sheets[0]!.title).toBe('Hello');
    expect(re.sheets[0]!.rootTopic.structureClass).toBe('org.xmind.ui.map.unbalanced');
    expect(re.dataStructureVersion).toBe('3');
    expect(re.activeSheetId).toBe(re.sheets[0]!.id);
    const c = json(writeWorkbook(wb), 'content.json');
    expect(c[0].class).toBe('sheet');
    expect(c[0].rootTopic.class).toBe('topic');
  });
});

describe('errors', () => {
  it('rejects non-zip', () => {
    expect(() => readWorkbook(new Uint8Array([1, 2, 3]))).toThrow(XmindFormatError);
  });
  it('rejects a zip without content', () => {
    const { zipSync, strToU8 } = require('fflate') as typeof import('fflate');
    expect(() => readWorkbook(zipSync({ 'a.txt': strToU8('x') }))).toThrow(/neither content\.json/);
  });
  it('rejects broken content.json', () => {
    const { zipSync, strToU8 } = require('fflate') as typeof import('fflate');
    expect(() => readWorkbook(zipSync({ 'content.json': strToU8('{') }))).toThrow(/not valid JSON/);
  });
});
