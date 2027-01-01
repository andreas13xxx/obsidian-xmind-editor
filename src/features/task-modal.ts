import { Modal, Notice } from 'obsidian';
import type { App } from 'obsidian';
import { t } from '../i18n';
import { DEPENDENCY_TYPES, applyPlan, dayStart, hasCycle, dueOf, findTopic, isSummary, plannedTaskOf, plannedTopics, predecessorsOf, spanDays, successorsOf, wouldCycle } from '../model';
import type { Dependency, DependencyType, PlanPatch, Sheet, Topic } from '../model';
import { makeMovableResizable } from './modal-frame';

/** What the window hands back: the edits (own task and tasks that link to it) or the removal of the task. */
export type TaskModalResult = { kind: 'edit'; entries: Array<{ id: string; patch: PlanPatch }> } | { kind: 'remove' };

const PROGRESS = [0, 0.25, 0.5, 0.75, 1];

export const toInputDate = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** A `yyyy-mm-dd` value of a date input as a local midnight; undefined when it is empty or not a date. */
export function fromInputDate(v: string): number | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return undefined;
  const ms = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  return Number.isFinite(ms) ? ms : undefined;
}

/**
 * XMind 27's task window: progress, priority, duration, start and due date, predecessors, successors, assignee and the
 * lock for the duration. Start, due date and duration depend on each other (a new start keeps the duration, a new due
 * date or duration changes the other one). A summary task takes dates and progress from its sub-tasks, so those
 * fields are only shown.
 */
export class TaskModal extends Modal {
  constructor(
    app: App,
    private readonly sheet: Sheet,
    private readonly topicId: string,
    private readonly onSubmit: (r: TaskModalResult) => void,
    private readonly opts: { now?: () => number; onClosed?: () => void } = {},
  ) {
    super(app);
  }

  override onOpen(): void {
    const topic = findTopic(this.sheet, this.topicId);
    if (!topic) {
      this.close();
      return;
    }
    this.modalEl.setAttribute('data-plugin-id', 'map-weaver');
    this.modalEl.addClass('mw-task-modal');
    this.titleEl.setText(t('task.title'));
    makeMovableResizable(this.modalEl, this.titleEl, { minWidth: 360, minHeight: 300 });
    const existing = plannedTaskOf(topic);
    const summary = isSummary(topic);
    const el = this.contentEl;
    el.empty();

    const row = (label: string, parent: HTMLElement = el): HTMLElement => {
      const r = parent.createDiv({ cls: 'mw-task-row' });
      r.createDiv({ cls: 'mw-task-label', text: label });
      return r.createDiv({ cls: 'mw-task-field' });
    };

    row(t('task.name')).createSpan({ text: topic.title || '—' });

    // --- progress, priority
    const progress = row(t('task.progress')).createEl('select');
    const current = existing ? Math.round(existing.progress * 100) / 100 : 0;
    for (const p of [...new Set([...PROGRESS, current])].sort((a, b) => a - b)) progress.createEl('option', { value: String(p), text: `${Math.round(p * 100)} %` });
    progress.value = String(current);
    progress.disabled = summary;
    const priority = row(t('task.priority')).createEl('select');
    for (let p = 1; p <= 9; p++) priority.createEl('option', { value: String(p), text: `P${p}` });
    priority.value = String(existing?.priority ?? 2);

    // --- duration, start, due
    let start = existing?.start !== undefined ? dayStart(existing.start) : dayStart((this.opts.now ?? Date.now)());
    let days = existing?.start !== undefined ? (existing.days ?? 1) : 1;
    // the dates are written only when the user changed them (a saved milestone stays a milestone)
    let datesEdited = existing?.start === undefined;
    const durationField = row(t('task.duration'));
    const duration = durationField.createEl('input', { type: 'number', attr: { min: '0', step: '1' } });
    durationField.createSpan({ cls: 'mw-task-unit', text: t('task.days') });
    const startInput = row(t('task.start')).createEl('input', { type: 'date' });
    const dueInput = row(t('task.due')).createEl('input', { type: 'date' });
    const show = (): void => {
      duration.value = String(days);
      startInput.value = toInputDate(start);
      dueInput.value = toInputDate(dueOf(start, days));
    };
    show();
    duration.addEventListener('change', () => {
      const n = Math.round(Number(duration.value));
      if (Number.isFinite(n) && n >= 0) days = n;
      datesEdited = true;
      show();
    });
    startInput.addEventListener('change', () => {
      start = fromInputDate(startInput.value) ?? start;
      datesEdited = true;
      show();
    });
    dueInput.addEventListener('change', () => {
      const due = fromInputDate(dueInput.value);
      if (due !== undefined) days = Math.max(1, spanDays(start, due));
      datesEdited = true;
      show();
    });
    for (const i of [duration, startInput, dueInput]) i.disabled = summary;
    if (summary) el.createDiv({ cls: 'mw-task-note', text: t('task.summaryNote') });

    // --- predecessors and successors
    const others = plannedTopics(this.sheet).filter((x) => x.id !== topic.id);
    const preds: Dependency[] = predecessorsOf(topic);
    const succs: Dependency[] = successorsOf(this.sheet, topic.id);
    const typeLabel = (d: DependencyType): string => t(`task.type.${d}`);
    const titleOf = (id: string): string => findTopic(this.sheet, id)?.title || id;
    const redraws: Array<() => void> = [];
    const links = (label: string, list: Dependency[], asPredecessor: boolean): void => {
      const box = row(label).createDiv({ cls: 'mw-task-links' });
      const opposite = asPredecessor ? succs : preds;
      const draw = (): void => {
        box.empty();
        list.forEach((d, i) => {
          const line = box.createDiv({ cls: 'mw-task-link' });
          line.createSpan({ cls: 'mw-task-link-title', text: titleOf(d.id) });
          line.createSpan({ cls: 'mw-task-link-type', text: typeLabel(d.type) });
          const x = line.createEl('button', { text: '×', cls: 'clickable-icon', attr: { type: 'button', 'aria-label': t('task.removeLink') } });
          x.addEventListener('click', () => {
            list.splice(i, 1);
            redraws.forEach((r) => r());
          });
        });
        const add = box.createDiv({ cls: 'mw-task-link-add' });
        const pick = add.createEl('select');
        pick.createEl('option', { value: '', text: t('task.pick') });
        // a link that would make the tasks wait for each other is not offered
        for (const o of others) {
          if (list.some((d) => d.id === o.id) || opposite.some((d) => d.id === o.id)) continue;
          if (asPredecessor ? wouldCycle(this.sheet, o.id, topic.id) : wouldCycle(this.sheet, topic.id, o.id)) continue;
          pick.createEl('option', { value: o.id, text: o.title || o.id });
        }
        const kind = add.createEl('select');
        for (const k of DEPENDENCY_TYPES) kind.createEl('option', { value: k, text: typeLabel(k) });
        const plus = add.createEl('button', { text: '+', cls: 'clickable-icon', attr: { type: 'button', 'aria-label': t('task.addLink') } });
        plus.addEventListener('click', () => {
          if (!pick.value) return;
          list.push({ type: kind.value as DependencyType, id: pick.value });
          redraws.forEach((r) => r());
        });
      };
      redraws.push(draw);
      draw();
    };
    links(t('task.predecessors'), preds, true);
    links(t('task.successors'), succs, false);

    // --- assignee, lock
    const assignee = row(t('task.assignee')).createEl('input', { type: 'text', attr: { placeholder: t('task.assigneeHint') } });
    assignee.value = (existing?.assignees ?? []).join(', ');
    const lock = row(t('task.lock')).createEl('input', { type: 'checkbox' });
    lock.checked = topic.task?.extra['lockDuration'] === true;

    // --- buttons
    const buttons = el.createDiv({ cls: 'modal-button-container' });
    const save = buttons.createEl('button', { text: t('editor.save'), cls: 'mod-cta' });
    buttons.createEl('button', { text: t('editor.cancel') }).addEventListener('click', () => this.close());
    if (existing) {
      const remove = buttons.createEl('button', { text: t('task.remove'), cls: 'mod-warning' });
      remove.addEventListener('click', () => {
        this.onSubmit({ kind: 'remove' });
        this.close();
      });
    }

    save.addEventListener('click', () => {
      const own: PlanPatch = {
        priority: Number(priority.value),
        assignees: assignee.value.split(',').map((a) => a.trim()).filter(Boolean),
        lockDuration: lock.checked,
        predecessors: preds,
      };
      if (!summary) {
        own.progress = Number(progress.value);
        if (datesEdited) {
          own.start = start;
          own.days = days;
        }
      }
      const entries: Array<{ id: string; patch: PlanPatch }> = [{ id: topic.id, patch: own }];
      entries.push(...this.successorEdits(succs));
      // the pickers only know the saved links: check the result too, so that two tasks never wait for each other
      const trial = structuredClone(this.sheet);
      for (const e of entries) if (e.patch.predecessors) applyPlan(findTopic(trial, e.id) as Topic, { predecessors: e.patch.predecessors });
      if (hasCycle(trial)) return void new Notice(t('task.cycle'));
      this.onSubmit({ kind: 'edit', entries });
      this.close();
    });
  }

  /** The tasks whose predecessors change because successors were added or removed here. */
  private successorEdits(after: Dependency[]): Array<{ id: string; patch: PlanPatch }> {
    const before = successorsOf(this.sheet, this.topicId);
    const key = (d: Dependency): string => `${d.type}:${d.id}`;
    const keep = new Set(after.map(key));
    const had = new Set(before.map(key));
    const touched = new Set<string>([...before.filter((d) => !keep.has(key(d))), ...after.filter((d) => !had.has(key(d)))].map((d) => d.id));
    const out: Array<{ id: string; patch: PlanPatch }> = [];
    for (const id of touched) {
      const task: Topic | undefined = findTopic(this.sheet, id);
      if (!task) continue;
      const preds = predecessorsOf(task).filter((p) => p.id !== this.topicId);
      for (const d of after) if (d.id === id) preds.push({ type: d.type, id: this.topicId });
      out.push({ id, patch: { predecessors: preds } });
    }
    return out;
  }

  override onClose(): void {
    this.contentEl.empty();
    this.opts.onClosed?.();
  }
}
