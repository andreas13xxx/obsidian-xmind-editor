// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderOutline } from '../../src/features/outline-view';
import { createTopic } from '../../src/model/types';

const DAY = 86400000;
// local midnight: XMind writes task times in the local time of the author
const D = (iso: string): number => { const [y, m, d] = iso.split("-").map(Number); return new Date(y!, m! - 1, d!).getTime(); };

function sheet() {
  const root = createTopic('Projekt', { id: 'root' });
  const a = createTopic('Phase', { id: 'a' });
  const leaf = createTopic('Aufgabe', { id: 'l', task: { progress: 0.5, extra: { start: D('2027-02-01'), due: D('2027-02-01') + 3 * DAY - 1, duration: 3 * DAY } } });
  a.children.attached = [leaf, createTopic('Notiz', { id: 'n' })];
  root.children.attached = [a, createTopic('Zu', { id: 'z', folded: true, children: { attached: [createTopic('versteckt', { id: 'v' })], detached: [], callout: [], summary: [], other: {} } })];
  return { id: 's', title: 's', rootTopic: root, relationships: [], zones: [], extra: {} };
}

describe('outline view', () => {
  it('lists the topics with levels, hides folded branches and shows task dates', () => {
    const host = document.createElement('div');
    renderOutline(host, sheet(), { rename: vi.fn(), fold: vi.fn(), addAfter: vi.fn(), select: vi.fn() });
    const titles = [...host.querySelectorAll('.mw-outline-title')].map((e) => e.textContent);
    expect(titles).toEqual(['Projekt', 'Phase', 'Aufgabe', 'Notiz', 'Zu']);
    expect(host.querySelector('.mw-outline-depth-0 .mw-outline-title')?.textContent).toBe('Projekt');
    const pills = [...host.querySelectorAll('.mw-outline-pill')].map((e) => e.textContent);
    expect(pills).toHaveLength(2);
    expect(pills[1]).toMatch(/^3 /);
  });

  it('renames on Enter and asks for the next topic', async () => {
    const host = document.createElement('div');
    const h = { rename: vi.fn(), fold: vi.fn(), addAfter: vi.fn(), select: vi.fn() };
    renderOutline(host, sheet(), h);
    const t = host.querySelector('[data-topic-id="n"]') as HTMLElement;
    t.textContent = 'Neu';
    t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(h.rename).toHaveBeenCalledWith('n', 'Neu');
    expect(h.addAfter).toHaveBeenCalledWith('n');
  });

  it('folds a main topic from its triangle', () => {
    const host = document.createElement('div');
    const h = { rename: vi.fn(), fold: vi.fn(), addAfter: vi.fn(), select: vi.fn() };
    renderOutline(host, sheet(), h);
    (host.querySelector('.mw-outline-lead.is-fold') as HTMLElement).click();
    expect(h.fold).toHaveBeenCalledWith('a', true);
  });
});
