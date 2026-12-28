import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createEmptyWorkbook, readWorkbook, writeWorkbook, XmindFormatError } from '../../src/format';
import { createTopic } from '../../src/model/types';

const json = (b: Uint8Array, name: string) => JSON.parse(strFromU8(unzipSync(b)[name]!));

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
