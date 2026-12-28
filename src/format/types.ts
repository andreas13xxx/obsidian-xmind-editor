import type { Workbook } from '../model/types';

/**
 * CONTRACT for the format layer.
 *
 * readWorkbook: bytes of a .xmind file -> Workbook.
 *  - Detects new JSON format (content.json) vs legacy XML (content.xml with real content).
 *  - 26.02+ files contain a placeholder content.xml (warning text); content.json wins.
 *  - Throws XmindFormatError with a user-readable message on broken input.
 *
 * writeWorkbook: Workbook -> bytes of a .xmind file (always JSON format).
 *  - Unknown fields from `extra` written back unchanged.
 *  - Keeps all `attachments` (resources, thumbnails, cache.json, unknown entries).
 *  - Writes manifest.json listing all entries; keeps the placeholder content.xml when it existed.
 *  - Round trip invariant: writeWorkbook(readWorkbook(b)) parsed as JSON equals the original
 *    content.json (deep equal, key order ignored) when the model was not changed.
 */
export interface FormatApi {
  readWorkbook(bytes: Uint8Array): Workbook;
  writeWorkbook(wb: Workbook): Uint8Array;
}

export class XmindFormatError extends Error {
  constructor(message: string, override readonly cause?: unknown) {
    super(message);
    this.name = 'XmindFormatError';
  }
}
