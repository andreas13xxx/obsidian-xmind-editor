import { createEmptyWorkbook, writeWorkbook } from '../../src/format';
import { createTopic } from '../../src/model/types';

/** A small map made in code, for tests that only need some valid `.xmind` bytes. */
export function sampleXmind(): Uint8Array {
  const wb = createEmptyWorkbook('Sample');
  const root = wb.sheets[0]!.rootTopic;
  root.title = 'Sample';
  root.children.attached.push(createTopic('Idea'), createTopic('Plan'), createTopic('Review'), createTopic('Ship'));
  return writeWorkbook(wb);
}
