#!/usr/bin/env node
/**
 * Builds the sample suite in test/suite/ (or SUITE_DIR): one .xmind file per generator in scripts/suite/. The files are
 * committed; `npm test` checks that they match the generators (test/suite.test.ts). `saved-by-xmind27.xmind` is not
 * generated: it is checks.xmind as XMind 27 saved it after colour themes were picked on its last six sheets.
 *
 *   npm run suite
 */
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(import.meta.dirname, 'suite');
let failed = false;
for (const f of readdirSync(dir).filter((x) => x.endsWith('.mjs') && x !== 'lib.mjs').sort()) {
  const r = spawnSync(process.execPath, [join(dir, f)], { stdio: 'inherit' });
  if (r.status !== 0) failed = true;
}
process.exit(failed ? 1 : 0);
