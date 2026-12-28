// Checks what Obsidian expects of a plugin release: manifest fields, matching versions, versions.json and the release files.
// Usage: node scripts/check-release.mjs [--tag <tag>] [--built]
import { existsSync, readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const tag = args.includes('--tag') ? args[args.indexOf('--tag') + 1] : undefined;
const built = args.includes('--built');
const errors = [];
const fail = (m) => errors.push(m);
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));

const manifest = read('manifest.json');
const pkg = read('package.json');
const versions = read('versions.json');

for (const k of ['id', 'name', 'version', 'minAppVersion', 'description', 'author', 'isDesktopOnly']) {
  if (manifest[k] === undefined || manifest[k] === '') fail(`manifest.json: "${k}" is missing`);
}
if (!/^[a-z0-9-]+$/.test(manifest.id ?? '')) fail('manifest.json: "id" may only contain lowercase letters, digits and dashes');
if (/obsidian/i.test(manifest.id ?? '')) fail('manifest.json: "id" must not contain "obsidian"');
if (/obsidian/i.test(manifest.name ?? '')) fail('manifest.json: "name" must not contain "obsidian"');
if (!/^\d+\.\d+\.\d+$/.test(manifest.version ?? '')) fail('manifest.json: "version" must look like 1.2.3');
if (!/^\d+\.\d+\.\d+$/.test(manifest.minAppVersion ?? '')) fail('manifest.json: "minAppVersion" must look like 1.2.3');
if ((manifest.description ?? '').length > 250) fail('manifest.json: "description" is longer than 250 characters');
if (!/[.!?)]$/.test(manifest.description ?? '')) fail('manifest.json: "description" should end with a full stop');
if (/^this (plugin|is a plugin)/i.test(manifest.description ?? '')) fail('manifest.json: "description" should not start with "This plugin"');
if (manifest.version !== pkg.version) fail(`version mismatch: manifest.json ${manifest.version}, package.json ${pkg.version}`);
if (versions[manifest.version] !== manifest.minAppVersion) fail(`versions.json needs "${manifest.version}": "${manifest.minAppVersion}"`);
if (tag !== undefined && tag !== manifest.version) fail(`tag "${tag}" must equal the manifest version "${manifest.version}" (no "v" prefix)`);
if (!existsSync('LICENSE')) fail('LICENSE is missing');
if (!existsSync('README.md')) fail('README.md is missing');
if (built) for (const f of ['main.js', 'manifest.json', 'styles.css']) if (!existsSync(f)) fail(`release file ${f} is missing (run npm run build)`);

if (errors.length) {
  console.error(errors.map((e) => `✗ ${e}`).join('\n'));
  process.exit(1);
}
console.log(`✓ release checks passed for ${manifest.id} ${manifest.version}`);
