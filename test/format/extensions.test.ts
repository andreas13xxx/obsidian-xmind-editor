import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { readWorkbook, writeWorkbook } from '../../src/format';
import { describeFixtures } from '../helpers/fixtures';

const bytes = () => new Uint8Array(readFileSync(new URL('../fixtures/Technologiekonferenz.xmind', import.meta.url)));
const content = (b: Uint8Array) => JSON.parse(strFromU8(unzipSync(b)['content.json']!));

describeFixtures(['Technologiekonferenz'], 'XMind 27 task and numbering extensions', () => {
  it('maps org.xmind.ui.task and org.xmind.ui.numbering into the model', () => {
    const wb = readWorkbook(bytes());
    const main = wb.sheets[0]!.rootTopic.children.attached[0]!;
    expect(main.task?.status).toBe('todo');
    expect(main.numbering).toMatchObject({ format: 'numeral-arabic', tiered: true });
    expect(main.children.attached[0]!.numbering).toMatchObject({ tiered: false });
    expect(JSON.stringify(main.extra)).not.toContain('"status"');
  });

  it('writes model changes back into the extension, keeping its position', () => {
    const wb = readWorkbook(bytes());
    const main = wb.sheets[0]!.rootTopic.children.attached[0]!;
    main.task = { status: 'done', extra: {} };
    delete main.numbering;
    const out = content(writeWorkbook(wb));
    const ext = out[0].rootTopic.children.attached[0].extensions;
    expect(ext).toEqual([{ provider: 'org.xmind.ui.task', content: { status: 'done' } }]);
  });

  it('adds the extension for a new task', () => {
    const wb = readWorkbook(bytes());
    const leaf = wb.sheets[0]!.rootTopic;
    leaf.task = { status: 'todo', extra: {} };
    const out = content(writeWorkbook(wb));
    expect(out[0].rootTopic.extensions).toContainEqual({ provider: 'org.xmind.ui.task', content: { status: 'todo' } });
  });
});
