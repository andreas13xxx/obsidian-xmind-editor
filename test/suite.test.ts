// @vitest-environment jsdom
/**
 * The sample suite (test/suite/*.xmind, built by `npm run suite`): every file is read, saved and read again, every sheet
 * is laid out and drawn. The files themselves must match their generators, so a change to a generator is committed
 * together with the files it writes.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { readWorkbook, writeWorkbook } from '../src/format';
import { DEFAULT_LAYOUT_OPTIONS, layoutSheetWithWarnings } from '../src/layout';
import { createSheetRenderer, exportSvg } from '../src/render';
import { fakeWidth } from './render/helpers';

const DIR = 'test/suite';
const FILES = readdirSync(DIR).filter((f) => f.endsWith('.xmind')).sort();
const GENERATED = readdirSync('scripts/suite').filter((f) => f.endsWith('.mjs') && f !== 'lib.mjs').map((f) => f.replace(/\.mjs$/, '.xmind'));
const load = (f: string): Uint8Array => new Uint8Array(readFileSync(join(DIR, f)));
const entries = (b: Uint8Array): Record<string, Uint8Array> => Object.fromEntries(Object.entries(unzipSync(b)).filter(([k]) => !k.endsWith('/')));

/** Layout warnings a file is expected to give (things the plugin reports on purpose). */
const EXPECTED_WARNINGS: Record<string, RegExp> = {
  'tables.xmind': /callouts, summaries, boundaries or floating topics/,
};

it('has a file for every generator', () => {
  for (const g of GENERATED) expect(FILES, g).toContain(g);
  expect(FILES.length).toBeGreaterThanOrEqual(GENERATED.length);
});

it('the committed files match the generators', () => {
  const out = mkdtempSync(join(tmpdir(), 'mw-suite-'));
  try {
    const r = spawnSync(process.execPath, ['scripts/make-suite.mjs'], { env: { ...process.env, SUITE_DIR: out }, encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    // the zip entries, not the zip bytes: the entries' dates are stored in local time, which differs between machines
    const same = (a: Uint8Array, b: Uint8Array): boolean => {
      const x = entries(a);
      const y = entries(b);
      return Object.keys(x).sort().join() === Object.keys(y).sort().join() && Object.keys(x).every((k) => Buffer.from(x[k]!).equals(Buffer.from(y[k]!)));
    };
    for (const g of GENERATED) expect(same(new Uint8Array(readFileSync(join(out, g))), load(g)), `${g} is out of date: run npm run suite`).toBe(true);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}, 60000);

describe.each(FILES)('%s', (file) => {
  const bytes = load(file);
  const wb = readWorkbook(bytes);

  it('opens', () => {
    expect(wb.sheets.length).toBeGreaterThan(0);
  });

  it('survives a save unchanged', () => {
    // an XMind 8 file is converted on the first save; from then on saving changes nothing
    const base = wb.sourceFormat === 'xmind-json' ? wb : readWorkbook(writeWorkbook(wb));
    const again = readWorkbook(writeWorkbook(base));
    const plain = (w: typeof wb): unknown => JSON.parse(JSON.stringify(w.sheets));
    expect(plain(again)).toEqual(plain(base));
    expect([...again.attachments.keys()].sort()).toEqual([...base.attachments.keys()].sort());
    if (wb.sourceFormat === 'xmind-json') {
      // what XMind wrote comes back as it was (keys the plugin does not know included)
      const a = JSON.parse(strFromU8(entries(bytes)['content.json']!));
      const b = JSON.parse(strFromU8(entries(writeWorkbook(wb))['content.json']!));
      expect(b).toEqual(a);
    }
  });

  it.each(wb.sheets.map((s, i) => [i, s.title] as const))('sheet %i (%s) lays out and draws', (i) => {
    const sheet = wb.sheets[i]!;
    const r = createSheetRenderer(document, { measureText: fakeWidth });
    r.prepare(wb, sheet, { resolveResource: (p) => wb.attachments.get(p), dark: false });
    const { result, warnings } = layoutSheetWithWarnings(sheet, { ...DEFAULT_LAYOUT_OPTIONS, measure: r.measure });
    const allowed = EXPECTED_WARNINGS[file];
    expect(warnings.filter((w) => !allowed?.test(w))).toEqual([]);
    for (const [id, p] of result.topics) for (const v of [p.rect.x, p.rect.y, p.rect.width, p.rect.height]) expect(Number.isFinite(v), id).toBe(true);
    for (const c of result.connectors) for (const p of c.points) expect(Number.isFinite(p.x) && Number.isFinite(p.y), `${c.fromId}->${c.toId}`).toBe(true);
    const svg = exportSvg(wb, sheet, result, { doc: document });
    expect(svg).toMatch(/^<svg/);
    expect(svg).not.toMatch(/NaN|undefined/);
  });
});

describe('what the suite covers', () => {
  const all = (f: string) => {
    const wb = readWorkbook(load(f));
    const topics: Array<ReturnType<typeof readWorkbook>['sheets'][number]['rootTopic']> = [];
    const walk = (t: (typeof topics)[number]): void => {
      topics.push(t);
      for (const g of [t.children.attached, t.children.detached, t.children.callout, t.children.summary]) g.forEach(walk);
    };
    for (const s of wb.sheets) walk(s.rootTopic);
    return { wb, topics };
  };

  it('reads every part of the XMind 8 file', () => {
    const { wb, topics } = all('xmind8.xmind');
    expect(wb.sourceFormat).toBe('xmind-legacy-xml');
    expect(wb.sheets).toHaveLength(2);
    expect(topics.some((t) => t.markers.length === 3 && t.labels.length === 2 && t.notes)).toBe(true);
    expect(topics.some((t) => t.folded)).toBe(true);
    expect(topics.some((t) => t.image?.src === 'xap:resources/bild.png')).toBe(true);
    expect(wb.attachments.has('resources/bild.png')).toBe(true);
    expect(topics.some((t) => t.href === 'https://www.xmind.net')).toBe(true);
    expect(wb.sheets[0]!.rootTopic.children.detached).toHaveLength(1);
    expect(topics.some((t) => t.children.callout.length)).toBe(true);
    expect(topics.some((t) => t.boundaries.length && t.summaries.length)).toBe(true);
    expect(wb.sheets[0]!.relationships).toHaveLength(1);
    expect(topics.find((t) => t.markers.length === 3)?.style?.properties['svg:fill']).toBe('$none$');
  });

  it('carries every content kind in content.xmind', () => {
    const { wb, topics } = all('content.xmind');
    expect(wb.attachments.size).toBeGreaterThanOrEqual(4);
    for (const check of [
      (t: (typeof topics)[number]) => t.numbering?.format === 'lowercase-roman',
      (t: (typeof topics)[number]) => t.numbering?.prefix === 'Schritt ',
      (t: (typeof topics)[number]) => t.task?.status === 'done',
      (t: (typeof topics)[number]) => !!t.notes?.html,
      (t: (typeof topics)[number]) => t.href?.startsWith('xmind:#') === true,
      (t: (typeof topics)[number]) => t.image?.align === 'bottom',
      (t: (typeof topics)[number]) => !!t.titleSpans?.length,
      (t: (typeof topics)[number]) => t.folded,
      (t: (typeof topics)[number]) => t.customWidth === 90,
      (t: (typeof topics)[number]) => t.children.callout.length === 2,
    ]) expect(topics.some(check), check.toString()).toBe(true);
    expect(wb.sheets.some((s) => (s.extra['legend'] as { visibility?: string } | undefined)?.visibility === 'visible')).toBe(true);
  });

  it('has every built-in theme', async () => {
    const { THEME_PRESETS } = await import('../src/features/themes');
    const { wb } = all('themes.xmind');
    expect(wb.sheets.length).toBe(THEME_PRESETS.length + 5);
  });
});
