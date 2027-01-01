import type { LayoutResult, Side } from '../layout/index';
import type { ZoneFrame } from '../model/index';
import {
  addBoundary,
  adoptInZones,
  moveZone,
  addChild,
  addFloatingTopic,
  addParent,
  addSibling,
  addSummary,
  compositeCommand,
  deleteTopics,
  findSheet,
  foldAll,
  getTopic,
  locate,
  moveTopic,
  moveTopics,
  pruneNested,
  rename,
  setFolded,
  setTask,
  toggleMarker,
  unfoldAll,
} from '../model/index';
import type { Command, DropTarget, EditCommandStack, Point, Sheet } from '../model/index';
import { buildClipboard, topicsFromClipboard } from './clipboard';
import type { ClipboardInput, ClipboardPayload } from './clipboard';
import { CMD } from './commands';
import type { Lang } from './commands';
import { Keymap, isPrintableKey } from './keymap';
import type { KeyEventLike } from './keymap';
import { Selection } from './selection';

export interface InlineEditOptions {
  /** Replace the title with this text (type-to-edit: the pressed character). */
  initialText?: string;
  /** Select the whole current title (F2, double click, new topic). */
  selectAll?: boolean;
  /** The topic was just created; cancelling the edit removes it again. */
  isNew?: boolean;
}

export interface ControllerCallbacks {
  getLayout(): LayoutResult;
  /** Must bring the layout up to date before the next `getLayout()` (the controller asks for an edit right after a render request). */
  requestRender(): void;
  startInlineEdit(topicId: string, opts: InlineEditOptions): void;
  openNoteEditor(topicId: string): void;
  openTaskEditor(topicId: string): void;
  openLinkPicker(topicId: string): void;
  notify(message: string): void;
  /** When set, copy/cut keys call it. When missing, the keys are not handled so the browser's copy event can fire. */
  writeClipboard?(payload: ClipboardPayload): void;
  /** When set, the paste key calls it. When missing, the paste key is left to the browser's paste event. */
  readClipboard?(): ClipboardInput | null | Promise<ClipboardInput | null>;
  /** True while a title editor has focus: the controller then ignores keys. */
  isEditing?(): boolean;
}

export type NeighborFn = (layout: LayoutResult, topicId: string, direction: Side) => string | undefined;

export interface ControllerOptions {
  stack: EditCommandStack;
  getSheetId(): string;
  callbacks: ControllerCallbacks;
  neighbor: NeighborFn;
  selection?: Selection;
  keymap?: Keymap;
  lang?: Lang;
}

const MESSAGES = {
  en: {
    rootDelete: 'The central topic cannot be deleted.',
    rootParent: 'The central topic has no parent to insert before.',
    rootMove: 'The central topic cannot be moved.',
    nothingSelected: 'Select a topic first.',
    needSiblings: 'Select the sibling topics the summary or boundary should cover.',
    failed: 'Action failed: ',
  },
  de: {
    rootDelete: 'Das zentrale Thema kann nicht gelöscht werden.',
    rootParent: 'Vor dem zentralen Thema kann kein übergeordnetes Thema eingefügt werden.',
    rootMove: 'Das zentrale Thema kann nicht verschoben werden.',
    nothingSelected: 'Wähle zuerst ein Thema aus.',
    needSiblings: 'Wähle die Geschwisterthemen aus, die die Zusammenfassung oder Umrandung umfassen soll.',
    failed: 'Aktion fehlgeschlagen: ',
  },
} as const;

/**
 * Turns keyboard events and pointer intents into model commands. No DOM access: everything the
 * view has to do goes through `callbacks`.
 */
export class EditorController {
  readonly selection: Selection;
  readonly keymap: Keymap;
  private readonly stack: EditCommandStack;
  private readonly cb: ControllerCallbacks;
  private readonly neighborFn: NeighborFn;
  private readonly getSheetId: () => string;
  private readonly lang: Lang;

  constructor(opts: ControllerOptions) {
    this.stack = opts.stack;
    this.cb = opts.callbacks;
    this.neighborFn = opts.neighbor;
    this.getSheetId = () => opts.getSheetId();
    this.selection = opts.selection ?? new Selection();
    this.keymap = opts.keymap ?? new Keymap();
    this.lang = opts.lang ?? 'en';
  }

  private get msg() {
    return MESSAGES[this.lang];
  }
  private get sheet(): Sheet {
    return findSheet(this.stack.workbook, this.getSheetId());
  }
  private render(): void {
    this.selection.prune(this.sheet);
    this.cb.requestRender();
  }

  /** Runs a command; failures are shown to the user and logged, never swallowed. */
  private exec(cmd: Command): boolean {
    try {
      this.stack.execute(cmd);
      return true;
    } catch (e) {
      console.error('[map-weaver] command failed:', cmd.label, e);
      this.cb.notify(this.msg.failed + (e instanceof Error ? e.message : String(e)));
      return false;
    }
  }

  private target(): string {
    return this.selection.primary ?? this.sheet.rootTopic.id;
  }

  // ---- keyboard ----

  /** Returns true when the event was handled (the host should then call preventDefault). */
  handleKeyDown(ev: KeyEventLike): boolean {
    if (ev.isComposing || this.cb.isEditing?.()) return false;
    const id = this.keymap.resolve(ev);
    if (id) {
      const handled = this.run(id);
      if (handled) ev.preventDefault?.();
      return handled;
    }
    if (isPrintableKey(ev) && this.selection.primary) {
      // Type-to-edit: the typed character replaces the title.
      this.cb.startInlineEdit(this.selection.primary, { initialText: ev.key });
      ev.preventDefault?.();
      return true;
    }
    return false;
  }

  /** Runs a command by id (keyboard, command palette, context menu). False = not handled. */
  run(commandId: string): boolean {
    const sheetId = this.getSheetId();
    const sel = this.selection;
    switch (commandId) {
      case CMD.addChild:
        return this.addAndEdit(addChild(sheetId, this.target()));
      case CMD.addSibling:
        return this.addAndEdit(addSibling(sheetId, this.target()));
      case CMD.addSiblingBefore:
        return this.addAndEdit(addSibling(sheetId, this.target(), { position: 'before' }));
      case CMD.addParent: {
        const id = this.target();
        if (id === this.sheet.rootTopic.id) {
          this.cb.notify(this.msg.rootParent);
          return true;
        }
        return this.addAndEdit(addParent(sheetId, id));
      }
      case CMD.delete:
        return this.deleteSelected();
      case CMD.edit:
        if (sel.primary) this.cb.startInlineEdit(sel.primary, { selectAll: true });
        return true;
      case CMD.editNote:
        if (sel.primary) this.cb.openNoteEditor(sel.primary);
        return true;
      case CMD.editTask:
        if (sel.primary) this.cb.openTaskEditor(sel.primary);
        return true;
      case CMD.editLink:
        if (sel.primary) this.cb.openLinkPicker(sel.primary);
        return true;
      case CMD.toggleFold:
        return this.toggleFold();
      case CMD.foldAll:
        this.exec(foldAll(sheetId));
        this.render();
        return true;
      case CMD.unfoldAll:
        this.exec(unfoldAll(sheetId));
        this.render();
        return true;
      case CMD.navUp:
        return this.navigate('up');
      case CMD.navDown:
        return this.navigate('down');
      case CMD.navLeft:
        return this.navigate('left');
      case CMD.navRight:
        return this.navigate('right');
      case CMD.selectAll:
        sel.selectAll(this.sheet, new Set(this.cb.getLayout().topics.keys()));
        this.cb.requestRender();
        return true;
      case CMD.selectSiblings:
        sel.selectSiblings(this.sheet);
        this.cb.requestRender();
        return true;
      case CMD.moveUp:
        return this.reorder(-1);
      case CMD.moveDown:
        return this.reorder(1);
      case CMD.addSummary:
        return this.coverSelected((id, range) => addSummary(sheetId, id, range));
      case CMD.addBoundary:
        return this.coverSelected((id, range) => addBoundary(sheetId, id, { range }));
      case CMD.toggleTaskDone:
        return this.toggleDone();
      case CMD.undo:
      case CMD.redo: {
        try {
          if (commandId === CMD.undo) this.stack.undo();
          else this.stack.redo();
        } catch (e) {
          console.error('[map-weaver] undo/redo failed', e);
          this.cb.notify(this.msg.failed + (e instanceof Error ? e.message : String(e)));
        }
        this.render();
        return true;
      }
      case CMD.copy:
        if (!this.cb.writeClipboard) return false;
        this.handleCopy();
        return true;
      case CMD.cut:
        if (!this.cb.writeClipboard) return false;
        this.handleCut();
        return true;
      case CMD.paste: {
        const cb = this.cb;
        if (!cb.readClipboard) return false;
        void Promise.resolve(cb.readClipboard()).then(
          (input) => {
            if (input) this.handlePaste(input);
          },
          (e: unknown) => {
            console.error('[map-weaver] reading the clipboard failed', e);
            this.cb.notify(this.msg.failed + (e instanceof Error ? e.message : String(e)));
          },
        );
        return true;
      }
      default:
        return false;
    }
  }

  private addAndEdit(cmd: Command & { topicId: string }): boolean {
    if (!this.exec(cmd)) return true;
    this.selection.select(cmd.topicId);
    this.pendingNew = { id: cmd.topicId, cmd };
    this.render();
    this.cb.startInlineEdit(cmd.topicId, { selectAll: true, isNew: true });
    return true;
  }
  private pendingNew: { id: string; cmd: Command } | undefined;

  private deleteSelected(): boolean {
    const sheet = this.sheet;
    const ids = this.selection.ids.filter((id) => id !== sheet.rootTopic.id);
    if (ids.length === 0) {
      this.cb.notify(this.selection.size ? this.msg.rootDelete : this.msg.nothingSelected);
      return true;
    }
    const top = pruneNested(sheet, ids);
    const first = locate(sheet, top[0]!);
    if (!this.exec(deleteTopics(this.getSheetId(), ids))) return true;
    if (first) this.selection.select(first.parent.id);
    this.render();
    return true;
  }

  private toggleFold(): boolean {
    const sheet = this.sheet;
    const withKids = this.selection.ids.map((id) => getTopic(sheet, id)).filter((t) => t.children.attached.length > 0);
    if (withKids.length === 0) return true;
    const fold = withKids.some((t) => !t.folded);
    this.exec(
      setFolded(
        this.getSheetId(),
        withKids.map((t) => t.id),
        fold,
      ),
    );
    this.render();
    return true;
  }

  private navigate(dir: Side): boolean {
    const from = this.selection.primary;
    if (!from) {
      this.selection.select(this.sheet.rootTopic.id);
      this.cb.requestRender();
      return true;
    }
    const to = this.neighborFn(this.cb.getLayout(), from, dir);
    if (to) {
      this.selection.select(to);
      this.cb.requestRender();
    }
    return true;
  }

  /** Alt+Up/Down: moves the selected topic among its siblings. */
  private reorder(step: -1 | 1): boolean {
    const id = this.selection.primary;
    if (!id) return true;
    const loc = locate(this.sheet, id);
    if (!loc || loc.kind !== 'attached') return true;
    const sibs = loc.parent.children.attached;
    const other = sibs[loc.index + step];
    if (!other) return true;
    this.exec(moveTopic(this.getSheetId(), id, { targetId: other.id, position: step < 0 ? 'before' : 'after' }));
    this.render();
    return true;
  }

  /** Summary / boundary over the selected siblings. */
  private coverSelected(make: (parentId: string, range: { start: number; end: number }) => Command & { summaryTopicId?: string }): boolean {
    const sheet = this.sheet;
    const locs = this.selection.ids.map((id) => locate(sheet, id));
    const first = locs[0];
    if (!first || first.kind !== 'attached' || locs.some((l) => !l || l.parent !== first.parent || l.kind !== 'attached')) {
      this.cb.notify(this.msg.needSiblings);
      return true;
    }
    const idx = locs.map((l) => l!.index);
    const cmd = make(first.parent.id, { start: Math.min(...idx), end: Math.max(...idx) });
    if (!this.exec(cmd)) return true;
    this.render();
    if (cmd.summaryTopicId) {
      this.pendingNew = { id: cmd.summaryTopicId, cmd };
      this.selection.select(cmd.summaryTopicId);
      this.render();
      this.cb.startInlineEdit(cmd.summaryTopicId, { selectAll: true, isNew: true });
    }
    return true;
  }

  private toggleDone(): boolean {
    const ids = this.selection.ids;
    if (ids.length === 0) return true;
    this.exec(toggleMarker(this.getSheetId(), ids, 'task-done'));
    this.render();
    return true;
  }

  // ---- inline edit result ----

  /**
   * The title editor finished. `text === null` means cancelled. A cancelled new topic is removed again
   * (undo of its creation) when nothing was executed after it.
   */
  finishEdit(topicId: string, text: string | null, opts: { isNew?: boolean; merge?: boolean } = {}): void {
    const pending = this.pendingNew;
    if (pending?.id === topicId) this.pendingNew = undefined;
    if (text === null) {
      if (opts.isNew && pending?.id === topicId && this.stack.peekUndo() === pending.cmd) {
        try {
          this.stack.undo();
        } catch (e) {
          console.error('[map-weaver] removing the cancelled topic failed', e);
          this.cb.notify(this.msg.failed + (e instanceof Error ? e.message : String(e)));
        }
        this.selection.prune(this.sheet);
      }
      this.render();
      return;
    }
    const current = getTopic(this.sheet, topicId);
    if (current.title !== text) this.exec(rename(this.getSheetId(), topicId, text, { merge: !!opts.merge }));
    this.render();
  }

  // ---- clipboard (also callable from DOM copy/cut/paste events) ----

  handleCopy(): ClipboardPayload | undefined {
    if (this.selection.size === 0) {
      this.cb.notify(this.msg.nothingSelected);
      return undefined;
    }
    try {
      const payload = buildClipboard(this.sheet, this.selection.ids);
      this.cb.writeClipboard?.(payload);
      return payload;
    } catch (e) {
      console.error('[map-weaver] copy failed', e);
      this.cb.notify(this.msg.failed + (e instanceof Error ? e.message : String(e)));
      return undefined;
    }
  }

  handleCut(): ClipboardPayload | undefined {
    const payload = this.handleCopy();
    if (payload) this.deleteSelected();
    return payload;
  }

  /** Pastes topics (internal JSON) or text (outline) as children of the selected topic. */
  handlePaste(input: ClipboardInput): boolean {
    let topics;
    try {
      topics = topicsFromClipboard(input);
    } catch (e) {
      console.error('[map-weaver] paste failed', e);
      this.cb.notify(this.msg.failed + (e instanceof Error ? e.message : String(e)));
      return true;
    }
    if (topics.length === 0) return false;
    const parent = this.target();
    const sheetId = this.getSheetId();
    const cmds = topics.map((t) => addChild(sheetId, parent, { topic: t }));
    if (!this.exec(cmds.length === 1 ? cmds[0]! : compositeCommand('Paste', cmds))) return true;
    this.selection.set(cmds.map((c) => c.topicId));
    this.render();
    return true;
  }

  // ---- pointer intents ----

  /** Click on a topic. `additive` = Ctrl/Cmd, `range` = Shift. */
  pointerSelect(topicId: string, mods: { additive?: boolean; range?: boolean } = {}): void {
    if (mods.range) this.selection.selectRangeTo(this.sheet, topicId);
    else if (mods.additive) this.selection.toggle(topicId);
    else this.selection.select(topicId);
    this.cb.requestRender();
  }

  /** Click on the empty canvas. */
  pointerSelectNone(): void {
    this.selection.clear();
    this.cb.requestRender();
  }

  /** Double click on a topic. */
  pointerEdit(topicId: string): void {
    this.selection.select(topicId);
    this.cb.requestRender();
    this.cb.startInlineEdit(topicId, { selectAll: true });
  }

  /** Click on the fold marker. */
  pointerToggleFold(topicId: string): void {
    const t = getTopic(this.sheet, topicId);
    this.exec(setFolded(this.getSheetId(), [topicId], !t.folded));
    this.render();
  }

  /** Drop of dragged topics: onto a topic as child (`child`) or next to it (`before` / `after`). */
  dropTopics(topicIds: readonly string[], drop: DropTarget): void {
    const sheet = this.sheet;
    if (topicIds.includes(sheet.rootTopic.id)) {
      this.cb.notify(this.msg.rootMove);
      return;
    }
    const sheetId = this.getSheetId();
    const move = moveTopics(sheetId, topicIds, drop);
    // a topic let go on a zone joins that zone
    if (this.exec('floating' in drop ? compositeCommand('Move topics', [move, adoptInZones(sheetId, topicIds, this.zoneFrames())]) : move)) {
      this.selection.set(topicIds);
    }
    this.render();
  }

  /** The zones as drawn (a zone that fits its content is drawn from its topics), as the model's ops need them. */
  private zoneFrames(): Map<string, ZoneFrame> {
    const out = new Map<string, ZoneFrame>();
    for (const z of this.cb.getLayout().zones ?? []) {
      out.set(z.id, z.rect);
    }
    return out;
  }

  /** A zone was dragged: it moves with its topics and the zones that lie inside it. */
  moveZoneBy(zoneId: string, dx: number, dy: number): void {
    this.exec(moveZone(this.getSheetId(), zoneId, dx, dy, this.zoneFrames()));
    this.render();
  }

  /** A floating topic was dragged to a new place. */
  moveFloating(topicId: string, position: Point): void {
    const sheetId = this.getSheetId();
    this.exec(compositeCommand('Move topic', [moveTopic(sheetId, topicId, { floating: position }), adoptInZones(sheetId, [topicId], this.zoneFrames())]));
    this.render();
  }

  /** Double click on empty canvas: new floating topic. */
  createFloating(position: Point): void {
    const sheetId = this.getSheetId();
    const add = addFloatingTopic(sheetId, position);
    // a topic made inside a zone joins that zone
    this.addAndEdit(Object.assign(compositeCommand('Add floating topic', [add, adoptInZones(sheetId, [add.topicId], this.zoneFrames())]), { topicId: add.topicId }));
  }

  /** Sets a task's progress (e.g. from a checkbox on the topic). */
  setTaskProgress(topicId: string, progress: number): void {
    const t = getTopic(this.sheet, topicId);
    this.exec(setTask(this.getSheetId(), topicId, { ...(t.task ?? { extra: {} }), progress }));
    this.render();
  }
}
