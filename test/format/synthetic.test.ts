import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { readWorkbook, writeWorkbook } from '../../src/format';

// Hand-made content.json covering fields that the three real fixtures do not contain.
const content = [
  {
    id: 's1',
    class: 'sheet',
    title: 'S',
    rootTopic: {
      id: 'r',
      class: 'topic',
      title: 'Root',
      customFutureField: { a: [1, 2] },
      numbering: { numberFormat: 'org.xmind.numbering.arabic', prefix: '(', suffix: ')', unknownKey: 1 },
      task: { progress: 0.5, due: '2026-12-31', weird: true },
      children: {
        attached: [
          {
            id: 'c1',
            title: 'C1',
            branch: 'folded',
            attributedTitle: [{ text: 'C', 'fo:font-weight': '700' }, { text: '1' }],
            labels: ['x'],
            boundaries: [{ id: 'b', range: '(0,1)', title: 'B' }, { id: 'bm', range: 'master' }],
            summaries: [{ id: 'sm', range: '(0,1)', topicId: 'st' }],
            children: { attached: [{ id: 'g1', title: 'G1' }], callout: [{ id: 'co', title: 'Call' }], summary: [{ id: 'st', title: 'Sum' }], futureKind: [{ id: 'fk', title: 'F' }] },
          },
        ],
      },
    },
    relationships: [
      { id: 'rel', end1Id: 'c1', end2Id: 'g1', title: 'T', controlPoints: { 0: { x: 1, y: 2 }, 1: { x: 3, y: 4 } }, lineEndPoints: { 0: { x: 0, y: 0 } } },
    ],
    theme: { id: 't', centralTopic: { id: 'x', properties: { 'fo:color': '#fff' } }, skeletonThemeId: 'sk', colorThemeId: 'co', weird: 'str' },
    zones: [{ id: 'z', foo: 'bar' }],
  },
];

it('round-trips fields absent from the fixtures', () => {
  const zip = zipSync({ 'content.json': strToU8(JSON.stringify(content)) });
  const wb = readWorkbook(zip);
  const t = wb.sheets[0]!.rootTopic;
  expect(t.numbering?.format).toBe('org.xmind.numbering.arabic');
  expect(t.task?.progress).toBe(0.5);
  const c1 = t.children.attached[0]!;
  expect(c1.titleSpans).toEqual([{ text: 'C', style: { 'fo:font-weight': '700' } }, { text: '1' }]);
  expect(c1.children.callout[0]?.title).toBe('Call');
  expect(c1.children.other.futureKind?.[0]?.id).toBe('fk');
  expect(c1.summaries[0]?.range).toEqual({ start: 0, end: 1 });
  expect(wb.sheets[0]!.relationships[0]?.controlPoints?.['1']).toEqual({ x: 3, y: 4 });
  expect(wb.sheets[0]!.theme?.colorThemeId).toBe('co');
  const out = JSON.parse(strFromU8(unzipSync(writeWorkbook(wb))['content.json']!));
  expect(out).toEqual(content);
});
