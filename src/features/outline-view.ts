import { setIcon } from 'obsidian';
import { getLang, t } from '../i18n';
import { localDay, plannedTaskOf } from '../model/task';
import type { Sheet, Topic } from '../model/types';

export interface OutlineHandlers {
  rename(topicId: string, title: string): void;
  fold(topicId: string, folded: boolean): void;
  /** Enter at the end of a title: a new sibling after it (a child of the central topic for the central topic). */
  addAfter(topicId: string): void;
  select(topicId: string): void;
}

const DAY = 86400000;

/**
 * Outline view of a sheet, like XMind 27's "Outliner" (screenshot of tasks.xmind): the central topic as a title, the
 * main topics as headings with a fold triangle, deeper levels as bullets. Planned tasks show a progress ring and pills
 * with their dates and days. Titles are edited in place; Enter adds the next topic.
 */
export function renderOutline(host: HTMLElement, sheet: Sheet, h: OutlineHandlers, focusId?: string, caret?: number): void {
  host.empty();
  const lang = getLang() === 'de' ? 'de-DE' : 'en-US';
  const fmt = new Intl.DateTimeFormat(lang, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
  const days = (n: number): string => (getLang() === 'de' ? `${n} ${n === 1 ? 'Tag' : 'Tage'}` : `${n} ${n === 1 ? 'day' : 'days'}`);
  let focusEl: HTMLElement | undefined;

  const item = (parent: HTMLElement, topic: Topic, depth: number): void => {
    const row = parent.createDiv({ cls: `mw-outline-item mw-outline-depth-${Math.min(depth, 3)}` });
    const line = row.createDiv({ cls: 'mw-outline-line' });
    const kids = topic.children.attached;
    const lead = line.createSpan({ cls: 'mw-outline-lead' });
    if (depth === 1 && kids.length) {
      // main topics fold with a triangle; deeper levels show a bullet (XMind 27)
      lead.addClass('is-fold');
      lead.setAttribute('role', 'button');
      lead.setAttribute('aria-label', t('menu.fold'));
      setIcon(lead, topic.folded ? 'chevron-right' : 'chevron-down');
      lead.addEventListener('click', () => h.fold(topic.id, !topic.folded));
    } else if (depth > 1) {
      lead.addClass('is-bullet');
      if (kids.length) {
        lead.setAttribute('role', 'button');
        lead.addEventListener('click', () => h.fold(topic.id, !topic.folded));
        lead.toggleClass('is-folded', topic.folded);
      }
    }
    const task = plannedTaskOf(topic);
    if (task) {
      const ring = line.createSpan({ cls: 'mw-outline-progress', attr: { title: `${Math.round(task.progress * 100)}%` } });
      ring.setCssProps({ '--mw-progress': `${Math.round(task.progress * 360)}deg` });
    } else if (topic.task?.status) {
      line.createSpan({ cls: `mw-outline-check${topic.task.status === 'done' ? ' is-done' : ''}` });
    }
    const title = line.createSpan({ cls: 'mw-outline-title', text: topic.title, attr: { contenteditable: 'true', spellcheck: 'true', 'data-topic-id': topic.id } });
    let committed = false;
    const commit = (): void => {
      if (committed) return;
      committed = true;
      const value = (title.textContent ?? '').replace(/\n+/g, ' ');
      if (value !== topic.title) h.rename(topic.id, value);
    };
    title.addEventListener('focus', () => {
      committed = false;
      h.select(topic.id);
    });
    // after the focus moved on, so a redraw keeps the caret in the next title
    title.addEventListener('blur', () => window.setTimeout(commit, 0));
    title.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        commit();
        h.addAfter(topic.id);
      } else if (e.key === 'Escape') {
        title.textContent = topic.title;
        committed = true;
        title.blur();
      }
    });
    if (topic.id === focusId) focusEl = title;
    if (task?.start !== undefined) {
      const meta = row.createDiv({ cls: 'mw-outline-meta' });
      // whole days, first and last day both counted (XMind 27 outliner: 01.02.2027 - 18.02.2027, 18 days)
      const first = localDay(task.start);
      const last = Math.max(first, localDay(task.due ?? task.start));
      meta.createSpan({ cls: 'mw-outline-pill', text: `${fmt.format(first)} - ${fmt.format(last)}` });
      meta.createSpan({ cls: 'mw-outline-pill', text: days(task.days ?? Math.round((last - first) / DAY) + 1) });
      for (const a of task.assignees) meta.createSpan({ cls: 'mw-outline-pill', text: a });
    }
    if (topic.folded || !kids.length) return;
    const list = row.createDiv({ cls: 'mw-outline-children' });
    for (const k of kids) item(list, k, depth + 1);
  };

  const page = host.createDiv({ cls: 'mw-outline-page' });
  item(page, sheet.rootTopic, 0);
  if (focusEl) {
    const el = focusEl;
    window.requestAnimationFrame(() => {
      el.focus();
      const r = el.ownerDocument.createRange();
      const text = el.firstChild;
      if (caret !== undefined && text?.nodeType === 3) r.setStart(text, Math.min(caret, (text as Text).length));
      else {
        r.selectNodeContents(el);
        r.collapse(false);
      }
      r.collapse(true);
      const s = el.ownerDocument.getSelection();
      s?.removeAllRanges();
      s?.addRange(r);
    });
  }
}
