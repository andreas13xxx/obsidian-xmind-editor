import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readWorkbook } from '../../src/format';
import { layoutSheetWithWarnings } from '../../src/layout';
import type { PlacedTopic } from '../../src/layout';
import type { Topic } from '../../src/model/types';
import { options, overlappingPairs } from './helpers';
import { hasFixtures } from '../helpers/fixtures';

function count(t: Topic, depth = 0): number {
  if (depth > 0 && t.folded) return 1;
  return 1 + t.children.attached.reduce((n, k) => n + count(k, depth + 1), 0);
}

// Titles wrap in the real renderer (300px text width); the plain test measure would make a callout wider than any real one.
const wrapped = { ...options, measure: (t: Topic) => ({ width: Math.min(20 + 8 * t.title.length, 320), height: 30 }) };

describe('real files', () => {
  for (const name of ['KI', 'Mediation', 'Zeitmanagement', 'Technologiekonferenz', 'Flatwhite-Samples', 'Logik OrgChart', 'Stimmungsverfolger einer Woche', 'Tree brace', 'Fisch', 'Filmproduktion', 'Social-Media-Marketing', 'Versäumte Deadline', 'VS', 'Sechs wissenschaftliche Vorteile des frühen Aufstehens', 'B C G Matrix', 'Englisch Sprechfertigkeit', 'Organisation', 'Schulstundenplan', 'Weekly Schedule', 'Wie man Notizen effizienz nimmt', '🧾 LebensmittelEinkaufsliste']) {
    it.skipIf(!hasFixtures(name))(`${name}.xmind lays out without overlap`, () => {
      const wb = readWorkbook(new Uint8Array(readFileSync(`test/fixtures/${name}.xmind`)));
      for (const sheet of wb.sheets) {
        const { result, warnings } = layoutSheetWithWarnings(sheet, wrapped);
        expect(warnings).toEqual([]);
        expect(result.topics.size).toBeGreaterThanOrEqual(count(sheet.rootTopic));
        // two floating topics keep the positions the file gives them; a sliver of overlap (under 10px, as in clearOfTopics) is the author's
        const dups = overlappingPairs(result).filter((p) => {
          if (p.includes('undefined')) return false;
          const [a, b] = p.split('|').map((id) => result.topics.get(id)) as [PlacedTopic, PlacedTopic];
          // an empty floating shape is drawn over other topics on purpose (the circle round "Anna")
          if ([a, b].some((t) => t.role === 'floating' && t.topic.title.trim() === '' && !t.topic.children.attached.length)) return false;
          if (a.role !== 'floating' || b.role !== 'floating') return true;
          const w = Math.min(a.rect.x + a.rect.width, b.rect.x + b.rect.width) - Math.max(a.rect.x, b.rect.x);
          const h = Math.min(a.rect.y + a.rect.height, b.rect.y + b.rect.height) - Math.max(a.rect.y, b.rect.y);
          return w >= 10 && h >= 10;
        });
        expect(dups).toEqual([]);
        expect(Number.isFinite(result.bounds.width)).toBe(true);
      }
    });
  }
});
