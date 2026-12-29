#!/usr/bin/env node
/**
 * Visual check: draws every sheet of the sample suite (test/suite/*.xmind) in a real Chrome (real fonts, real text
 * measuring) with the plugin's own layout and renderer, and writes one PNG per sheet.
 *
 *   npm run visual                  every sheet of every suite file
 *   npm run visual -- "themes"      only sheets whose file name or sheet title contains the text
 *   npm run visual -- --update      also store the pictures as the new baseline (test/visual/baseline)
 *
 * Pictures go to .visual/ (with an index.html to look at them side by side). When a baseline exists the script says
 * how many pixels differ and fails above 2%. Set CHROME_PATH for another browser; VISUAL_NO_SANDBOX=1 passes --no-sandbox.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { buildSync } from 'esbuild';
import { strFromU8, unzipSync } from 'fflate';

const root = resolve(new URL('..', import.meta.url).pathname);
const out = join(root, '.visual');
const baseline = join(root, 'test/visual/baseline');
const tmp = join(out, 'tmp');
const args = process.argv.slice(2);
const update = args.includes('--update');
const filter = args.find((a) => !a.startsWith('--'));
const MAX_DIFF = 0.02;

const chrome = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
if (!chrome) {
  console.error('No Chrome found. Set CHROME_PATH.');
  process.exit(2);
}
const flags = ['--headless=new', '--disable-gpu', '--disable-crash-reporter', '--hide-scrollbars', `--user-data-dir=${join(tmp, 'profile')}`, ...(process.env.VISUAL_NO_SANDBOX ? ['--no-sandbox'] : [])];
const run = (extra) => spawnSync(chrome, [...flags, '--enable-logging=stderr', '--v=0', ...extra], { encoding: 'utf8', timeout: 120000 });

rmSync(out, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });
mkdirSync(baseline, { recursive: true });

const entry = (file, index) => `
import { readWorkbook } from ${JSON.stringify(join(root, 'src/format'))};
import { layoutSheetWithWarnings, DEFAULT_LAYOUT_OPTIONS } from ${JSON.stringify(join(root, 'src/layout'))};
import { createSheetRenderer, exportSvg } from ${JSON.stringify(join(root, 'src/render'))};
const wb = readWorkbook(Uint8Array.from(atob(${JSON.stringify(readFileSync(file).toString('base64'))}), (c) => c.charCodeAt(0)));
const sheet = wb.sheets[${index}];
const r = createSheetRenderer(document);
r.prepare(wb, sheet, { resolveResource: (p) => wb.attachments.get(p) });
const { result, warnings } = layoutSheetWithWarnings(sheet, { ...DEFAULT_LAYOUT_OPTIONS, measure: r.measure });
for (const w of warnings) console.error('LAYOUT WARNING: ' + w);
document.body.style.margin = '0';
document.body.innerHTML = exportSvg(wb, sheet, result, { doc: document });
`;

const suite = join(root, 'test/suite');
const todo = [];
for (const f of readdirSync(suite).filter((x) => x.endsWith('.xmind')).sort()) {
  // the sheet titles come from the file itself; an XMind 8 file is read in the browser only, so its sheets are counted there
  const file = join(suite, f);
  const titles = sheetTitles(file);
  titles.forEach((title, index) => {
    const name = `${basename(f, '.xmind')} ${index} ${title}`;
    if (!filter || name.toLowerCase().includes(filter.toLowerCase())) todo.push({ name, file, index });
  });
}
if (!todo.length) {
  console.error('No sheet matches.');
  process.exit(2);
}

let failed = 0;
const rows = [];
for (const { name, file, index } of todo) {
  const slug = name.replace(/[^\p{L}\p{N}]+/gu, '_').slice(0, 80);
  const bundle = join(tmp, `${slug}.js`);
  const entryFile = join(tmp, `${slug}.entry.mjs`);
  writeFileSync(entryFile, entry(file, index));
  buildSync({ entryPoints: [entryFile], bundle: true, format: 'iife', outfile: bundle, logLevel: 'error' });
  const page = join(tmp, `${slug}.html`);
  writeFileSync(page, `<!doctype html><html><body><script src="${encodeURI(slug)}.js"></script></body></html>`);

  // 1. size of the drawing, and anything the page logged as an error
  const dom = run(['--virtual-time-budget=8000', '--dump-dom', `file://${encodeURI(page)}`]);
  if (process.env.VISUAL_DUMP) writeFileSync(join(out, `${slug}.dom.html`), dom.stdout ?? '');
  const size = /<svg[^>]*\swidth="(\d+)"[^>]*\sheight="(\d+)"/.exec(dom.stdout ?? '');
  const logged = (dom.stderr ?? '').split('\n').filter((l) => /CONSOLE.*(error|Error|WARNING)/.test(l) || /Uncaught/.test(l));
  if (!size) {
    console.error(`FAIL ${name}: nothing was drawn`);
    logged.forEach((l) => console.error('  ' + l.slice(0, 300)));
    failed++;
    continue;
  }
  // 2. the picture
  const png = join(out, `${slug}.png`);
  run(['--virtual-time-budget=8000', `--screenshot=${png}`, `--window-size=${size[1]},${size[2]}`, `file://${encodeURI(page)}`]);
  if (!existsSync(png)) {
    console.error(`FAIL ${name}: no screenshot`);
    failed++;
    continue;
  }
  let note = 'new (no baseline yet)';
  const base = join(baseline, `${slug}.png`);
  if (existsSync(base)) {
    const ratio = diff(base, png, slug);
    note = ratio === undefined ? 'could not compare' : `${(ratio * 100).toFixed(2)}% differ from baseline`;
    if (ratio === undefined || ratio > MAX_DIFF) {
      note += ' -- FAIL';
      failed++;
    }
  }
  if (logged.length) {
    note += `; ${logged.length} message(s) in the console`;
    logged.slice(0, 3).forEach((l) => console.error('  ' + l.slice(0, 200)));
    failed++;
  }
  if (update) copyFileSync(png, base);
  console.log(`${name}: ${size[1]}x${size[2]}, ${note}`);
  rows.push({ name, slug, base: existsSync(base) });
}

writeFileSync(join(out, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Visual check</title><body style="font:14px sans-serif;background:#eee">${rows
  .map((r) => `<h3>${r.name}</h3><div style="display:flex;gap:12px;align-items:flex-start"><img src="${r.slug}.png" style="max-width:48%">${r.base ? `<img src="../test/visual/baseline/${r.slug}.png" style="max-width:48%">` : ''}</div>`)
  .join('')}</body>`);
rmSync(tmp, { recursive: true, force: true });
console.log(`Pictures: ${join(out, 'index.html')}${update ? ' (baseline updated)' : ''}`);
process.exit(failed ? 1 : 0);

/** Titles of the sheets of a suite file (content.json; for an XMind 8 file the <title> elements of its sheets). */
function sheetTitles(file) {
  const z = unzipSync(readFileSync(file));
  if (z['content.json']) return JSON.parse(strFromU8(z['content.json'])).map((s) => s.title ?? '');
  const xml = strFromU8(z['content.xml']);
  // one entry per <sheet>, so the index stays right for a sheet without a title
  const unescape = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  return xml.split(/<sheet\b[^>]*>/).slice(1).map((chunk) => unescape(/^\s*<title>([^<]*)<\/title>/.exec(chunk)?.[1] ?? ''));
}

/** Share of pixels that differ clearly between two PNGs, measured in the browser (canvas). */
function diff(a, b, slug) {
  const url = (f) => `data:image/png;base64,${readFileSync(f).toString('base64')}`;
  const page = join(tmp, `${slug}.diff.html`);
  writeFileSync(page, `<!doctype html><body><script>
    const load = (s) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = s; });
    (async () => {
      try {
        const [x, y] = await Promise.all([load(${JSON.stringify(url(a))}), load(${JSON.stringify(url(b))})]);
        if (x.width !== y.width || x.height !== y.height) { document.title = 'size ' + x.width + 'x' + x.height + ' vs ' + y.width + 'x' + y.height; return; }
        const data = (i) => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; };
        const p = data(x), q = data(y);
        let n = 0;
        for (let k = 0; k < p.length; k += 4) if (Math.abs(p[k] - q[k]) + Math.abs(p[k + 1] - q[k + 1]) + Math.abs(p[k + 2] - q[k + 2]) > 60) n++;
        document.title = 'ratio ' + n / (p.length / 4);
      } catch (e) { document.title = 'error ' + e; }
    })();
  </script></body>`);
  const r = run(['--virtual-time-budget=8000', '--dump-dom', `file://${encodeURI(page)}`]);
  const m = /<title>ratio ([\d.e-]+)<\/title>/.exec(r.stdout ?? '');
  if (!m) console.error(`  ${/<title>([^<]*)<\/title>/.exec(r.stdout ?? '')?.[1] ?? 'no result'}`);
  return m ? Number(m[1]) : undefined;
}
