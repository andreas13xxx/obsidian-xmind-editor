/** Public entry of the format layer: .xmind ZIP <-> Workbook. */
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { createTopic, newId, ROOT_STRUCTURE_DEFAULT, type Extra, type Workbook } from '../model/types';
import { decodeSheets, encodeSheets } from './json';
import { decodeLegacy } from './legacy';
import { XmindFormatError } from './types';

export { XmindFormatError } from './types';
export type { FormatApi } from './types';

const PLAIN_COPY = /\.(png|jpe?g|gif|webp|zip|pdf)$/i;

function parseJson(bytes: Uint8Array, name: string): unknown {
  try {
    return JSON.parse(strFromU8(bytes));
  } catch (e) {
    throw new XmindFormatError(`${name} is not valid JSON`, e);
  }
}

export function readWorkbook(bytes: Uint8Array): Workbook {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch (e) {
    throw new XmindFormatError('Not a valid .xmind file (cannot read the ZIP archive)', e);
  }
  const files = new Map<string, Uint8Array>();
  for (const [name, data] of Object.entries(entries)) if (!name.endsWith('/')) files.set(name, data);

  const contentJson = files.get('content.json');
  const contentXml = files.get('content.xml');
  const metaBytes = files.get('metadata.json');
  let metadata: Extra = {};
  if (metaBytes) {
    const m = parseJson(metaBytes, 'metadata.json');
    if (typeof m === 'object' && m !== null && !Array.isArray(m)) metadata = m as Extra;
  }

  const attachments = new Map<string, Uint8Array>();
  let wb: Workbook;
  if (contentJson) {
    const sheets = decodeSheets(parseJson(contentJson, 'content.json'));
    for (const [name, data] of files) {
      if (name === 'content.json' || name === 'metadata.json' || name === 'manifest.json') continue;
      attachments.set(name, data); // includes the placeholder content.xml
    }
    wb = { sheets, metadata, attachments, sourceFormat: 'xmind-json' };
  } else if (contentXml) {
    const styles = files.get('styles.xml');
    const sheets = decodeLegacy(strFromU8(contentXml), styles && strFromU8(styles));
    const converted = new Set(['content.xml', 'styles.xml', 'meta.xml', 'metadata.json', 'manifest.json']);
    for (const [name, data] of files) {
      if (converted.has(name) || name.startsWith('META-INF/')) continue;
      // XMind 8 stores files in attachments/; the JSON format uses resources/ (see legacy.ts fixSrc).
      attachments.set(name.replace(/^attachments\//, 'resources/'), data);
    }
    wb = { sheets, metadata, attachments, sourceFormat: 'xmind-legacy-xml' };
  } else {
    throw new XmindFormatError('Not an XMind file: neither content.json nor content.xml found');
  }
  const activeSheetId = metadata.activeSheetId;
  if (typeof activeSheetId === 'string') wb.activeSheetId = activeSheetId;
  const dsv = metadata.dataStructureVersion;
  if (typeof dsv === 'string') wb.dataStructureVersion = dsv;
  return wb;
}

export function writeWorkbook(wb: Workbook): Uint8Array {
  const metadata: Extra = { ...wb.metadata };
  if (wb.activeSheetId !== undefined) metadata.activeSheetId = wb.activeSheetId;

  const out: Zippable = {};
  const entries: string[] = [];
  const add = (name: string, data: Uint8Array, level: 0 | 6 = 6) => {
    out[name] = [data, { level }];
  };
  add('content.json', strToU8(JSON.stringify(encodeSheets(wb.sheets))));
  add('metadata.json', strToU8(JSON.stringify(metadata)));
  entries.push('content.json', 'metadata.json');
  let placeholder: Uint8Array | undefined;
  for (const [name, data] of wb.attachments) {
    if (name === 'content.xml') {
      placeholder = data;
      continue;
    }
    add(name, data, PLAIN_COPY.test(name) ? 0 : 6);
    entries.push(name);
  }
  // As written by XMind: manifest lists everything except itself and the placeholder content.xml.
  const manifest: Record<string, Record<string, never>> = {};
  for (const n of entries) manifest[n] = {};
  add('manifest.json', strToU8(JSON.stringify({ 'file-entries': manifest })));
  if (placeholder) add('content.xml', placeholder);
  return zipSync(out);
}

export function createEmptyWorkbook(title?: string): Workbook {
  const root = createTopic(title ?? 'Central Topic', {
    structureClass: ROOT_STRUCTURE_DEFAULT,
  });
  const sheetId = newId();
  return {
    sheets: [
      {
        id: sheetId,
        title: title ?? 'Map 1',
        rootTopic: root,
        relationships: [],
        zones: [],
        extra: { class: 'sheet', revisionId: newId(), topicOverlapping: 'overlap' },
      },
    ],
    activeSheetId: sheetId,
    metadata: {
      dataStructureVersion: '3',
      layoutEngineVersion: '5',
      creator: { name: 'Map Weaver', version: '0.1.0' },
    },
    attachments: new Map(),
    sourceFormat: 'xmind-json',
    dataStructureVersion: '3',
  };
}
