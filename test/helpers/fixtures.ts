import { describe, it } from 'vitest';
import { existsSync } from 'node:fs';

/**
 * Sample `.xmind` files are not part of the repository (their rights stay with their authors).
 * Put your own files with these names into `test/fixtures/` to run the tests that need them; without them those tests are skipped.
 */
export const fixturePath = (name: string): string => `test/fixtures/${name}.xmind`;
export const hasFixtures = (...names: string[]): boolean => names.every((n) => existsSync(fixturePath(n)));

/** `describe` for tests that need sample files; the body only runs when they exist. */
export function describeFixtures(names: string[], title: string, body: () => void): void {
  if (hasFixtures(...names)) describe(title, body);
  else describe.skip(title, () => it('needs the sample files in test/fixtures', () => undefined));
}

/** Like `describe.each`, but only for the names whose sample file exists. */
export function describeEachFixture(names: string[], title: string, body: (name: string) => void): void {
  const present = names.filter((n) => hasFixtures(n));
  if (present.length) describe.each(present)(title, body);
  else describe.skip(title, () => it('needs the sample files in test/fixtures', () => undefined));
}
