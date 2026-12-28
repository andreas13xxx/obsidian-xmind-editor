// Shared helpers of the sample suite generators (scripts/suite/*.mjs). Every generator is deterministic: ids come from
// a counter, so running the generators again gives the same zip entries and CI can check that test/suite matches the
// scripts (the zip's entry dates are written in local time, so the zip bytes differ between time zones).
import { zipSync, strToU8 } from 'fflate';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

let counter = 0;
let prefix = 'suite';

/** Starts a new id sequence for one file (call before building it). */
export function resetIds(name) {
  counter = 0;
  prefix = name.replace(/[^a-z0-9]+/gi, '').slice(0, 12).toLowerCase() || 'suite';
}

/** A stable id: the file's prefix and a counter, padded like XMind's ids. */
export function id() {
  counter++;
  return `${prefix}-${String(counter).padStart(6, '0')}`;
}

export const SUITE_DIR = process.env.SUITE_DIR ?? 'test/suite';
const MTIME = new Date('2026-01-01T00:00:00Z');

export const METADATA = { dataStructureVersion: '3', creator: { name: 'Vana', version: '27.01.05089' }, layoutEngineVersion: '5' };

/**
 * Writes `<SUITE_DIR>/<name>.xmind` (XMind 27 JSON format). `resources` maps zip paths (e.g. `resources/a.png`) to bytes
 * or text; `entries` adds raw files (XMind 8 files use it for content.xml).
 */
export function writeXmind(name, sheets, { resources = {}, entries } = {}) {
  if (sheets) tidy(sheets);
  const files = {};
  if (entries) {
    for (const [k, v] of Object.entries(entries)) files[k] = typeof v === 'string' ? strToU8(v) : v;
  } else {
    files['content.json'] = strToU8(JSON.stringify(sheets));
    files['metadata.json'] = strToU8(JSON.stringify(METADATA));
    const manifest = { 'file-entries': { 'content.json': {}, 'metadata.json': {} } };
    for (const k of Object.keys(resources)) manifest['file-entries'][k] = {};
    files['manifest.json'] = strToU8(JSON.stringify(manifest));
  }
  for (const [k, v] of Object.entries(resources)) files[k] = typeof v === 'string' ? strToU8(v) : v;
  mkdirSync(SUITE_DIR, { recursive: true });
  const path = join(SUITE_DIR, `${name}.xmind`);
  writeFileSync(path, zipSync(files, { mtime: MTIME }));
  console.log(`${path}: ${sheets ? sheets.length : '?'} sheets`);
}

/** Writes like XMind 27: no empty `children` and no empty `title` on topics, `zones` on every sheet. */
function tidy(v) {
  if (Array.isArray(v)) v.forEach(tidy);
  else if (v && typeof v === 'object') {
    if (v.class === 'sheet' && !v.zones) v.zones = [];
    if (v.title === '' && v.class !== 'sheet') delete v.title;
    for (const [k, x] of Object.entries(v)) {
      if (k === 'children' && x && typeof x === 'object' && Object.values(x).every((g) => Array.isArray(g) && g.length === 0)) delete v[k];
      else tidy(x);
    }
  }
}

/**
 * A small PNG: a w x h block in one colour with a darker 2px frame. The pixel data is stored, not compressed, so the
 * bytes do not depend on the zlib of the Node version that runs the generator.
 */
export function png(w, h, [r, g, b]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const u32 = (v) => {
    const o = Buffer.alloc(4);
    o.writeUInt32BE(v >>> 0);
    return o;
  };
  const chunk = (type, data) => {
    const t = Buffer.from(type, 'ascii');
    return Buffer.concat([u32(data.length), t, data, u32(crc(Buffer.concat([t, data])))]);
  };
  const ihdr = Buffer.concat([u32(w), u32(h), Buffer.from([8, 2, 0, 0, 0])]);
  const rows = [];
  for (let y = 0; y < h; y++) {
    rows.push(0);
    for (let x = 0; x < w; x++) {
      const edge = x < 2 || y < 2 || x >= w - 2 || y >= h - 2;
      rows.push(edge ? r >> 1 : r, edge ? g >> 1 : g, edge ? b >> 1 : b);
    }
  }
  const raw = Buffer.from(rows);
  // zlib stream of stored blocks
  const parts = [Buffer.from([0x78, 0x01])];
  for (let i = 0; i < raw.length || i === 0; i += 65535) {
    const block = raw.subarray(i, i + 65535);
    const last = i + 65535 >= raw.length ? 1 : 0;
    const len = Buffer.alloc(4);
    len.writeUInt16LE(block.length, 0);
    len.writeUInt16LE(~block.length & 0xffff, 2);
    parts.push(Buffer.from([last]), len, block);
  }
  let a = 1;
  let bb = 0;
  for (const x of raw) {
    a = (a + x) % 65521;
    bb = (bb + a) % 65521;
  }
  parts.push(u32((bb << 16) | a));
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', Buffer.concat(parts)), chunk('IEND', Buffer.alloc(0))]));
}
