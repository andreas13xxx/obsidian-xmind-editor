import { FileView, Menu, Notice, TFile, finishRenderMath, loadMathJax, normalizePath, renderMath, setIcon } from 'obsidian';
import type { ViewStateResult, WorkspaceLeaf } from 'obsidian';
import { css, makeDraggable } from '../features/dom';
import { openStructurePicker } from '../features/structure-picker';
import { openBrainstormUi } from '../features/brainstorm-ui';
import type { BrainstormUiHandle } from '../features/brainstorm-ui';
import { ConflictModal } from '../features/conflict-modal';
import { openInlineEditor } from '../features/inline-editor';
import type { InlineEditorHandle, InlineEditorOptions } from '../features/inline-editor';
import { LinkPicker } from '../features/link-picker';
import { openMarkerPicker } from '../features/marker-picker';
import { NoteModal } from '../features/note-modal';
import { PromptModal } from '../features/prompt-modal';
import { renderSheetTabs } from '../features/sheet-tabs';
import { GanttModal } from '../features/gantt';
import { TaskModal } from '../features/task-modal';
import { renderOutline } from '../features/outline-view';
import { renderSidebar } from '../features/sidebar';
import type { ObjectModel } from '../features/sidebar';
import { THEME_PRESETS } from '../features/themes';
import type { SidebarModel } from '../features/sidebar';
import { openStyleMenu } from '../features/style-menu';
import { buildToolbar } from '../features/toolbar';
import type { ToolbarHandle } from '../features/toolbar';
import { getLang, t } from '../i18n';
import { CanvasInput, hitFromTarget } from './canvas-input';
import type { Hit, PointerMods } from './canvas-input';
import {
  BrainstormSession,
  CLIPBOARD_MIME,
  CMD,
  DEFAULT_LAYOUT_OPTIONS,
  EditorController,
  SUPPORTED_STRUCTURES,
  effectiveStructure,
  isGridStructure,
  rename,
  setFolded,
  addChild,
  addSibling,
  gridColumns,
  alignByLevelOf,
  setExtendedStyle,
  setMapBackground,
  setMapProp,
  setLegendPosition,
  setLegendVisible,
  Selection,
  addRelationship,
  addSheet,
  createCommandStack,
  duplicateSheet,
  findSheet,
  findTopic,
  parentOf,
  hrefKind,
  layoutSheetWithWarnings,
  neighbor,
  readWorkbook,
  addZone,
  adoptInZones,
  compositeCommand,
  removeBoundary,
  removeZone,
  resizeZone,
  setZoneFolded,
  renameZone,
  zoneRect,
  zoneMembers,
  removeMarkerGroup,
  removeRelationship,
  removeSheet,
  removeSummary,
  renameSheet,
  reorderSheet,
  setCustomWidth,
  setPlans,
  shiftPlanned,
  removePlan,
  predecessorsOf,
  wouldCycle,
  setObjectStyle,
  setNumbering,
  numberingTargets,
  setTheme,
  setHref,
  setFormula,
  formulaOf,
  newId,
  setNote,
  setStructure,
  setStyleProps,
  toggleMarker,
  updateRelationship,
  writeWorkbook,
  createSheetRenderer,
  resolveTopicStyle,
  connectorPath,
} from './deps';
import type { ClipboardPayload, EditCommandStack, LayoutResult, SheetRendererEx, Topic, Workbook } from './deps';
import { exportGanttImage, exportSheet } from './export';
import type { ExportKind } from './export';
import { EXTENSION, VIEW_TYPE, bytesEqual, errorMessage, isDarkTheme, toArrayBuffer } from './host';
import type { MapWeaverContext } from './host';
import { loadWebFonts, missingWebFonts, usedFamilies } from './fonts';
import { SaveController } from './save-controller';
import type { ConflictChoice } from './save-controller';
import { Viewport } from './viewport';
import type { Box } from './viewport';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Two branches of a branch form, drawn with the real connector geometry (for the icons of the form picker). */
function branchIconPaths(form: string): string[] {
  const shape = ({ roundedfold: 'rounded-fold', fold: 'fold', straight: 'straight', arc: 'arc', roundedelbow: 'rounded-elbow', elbow: 'elbow', curve: 'curve' } as const)[form.toLowerCase() as 'curve'] ?? 'curve';
  const a = { x: 3, y: 13 };
  return [5, 21].map((y) => connectorPath([a, { x: 37, y }], shape));
}

/** The sidebar stays open or closed when you switch between maps. */
let sidebarOpen = false;
/** Dot grid behind the map (a view setting, not saved in the file). */
let dotGrid = false;
/** The numbering a topic shows in the sidebar: its own, or for the central topic the one of its main topics. */
function numberingOf(topic: Topic, rootId: string): Topic['numbering'] {
  return topic.numbering ?? (topic.id === rootId ? topic.children.attached.find((c) => c.numbering)?.numbering : undefined);
}

/** Whether a numbering chosen in the sidebar also goes to the siblings of the selected topic (kept while the view lives). */
let numberingSiblings = true;
/** Branch colours for "rainbow branches" when the theme brings none (colours of XMind's rainbow palette). */
const RAINBOW = '#F9423A #F6A04D #F3D321 #00BC7B #486AFF #4D49BE';

type ObjectSelection = { kind: 'relationship' | 'boundary' | 'summary' | 'zone'; id: string; ownerId?: string };

/**
 * Editor view for .xmind files. Owns the workbook of one open file: loading, rendering,
 * pan/zoom, editing UI and saving. Model edits happen only through commands on the stack.
 */
export class MindMapView extends FileView {
  override navigation = true;

  private readonly renderer: SheetRendererEx;
  private readonly viewport = new Viewport();
  private readonly viewports = new Map<string, { x: number; y: number; scale: number }>();
  private readonly save: SaveController;

  private toolbar?: ToolbarHandle;
  private statusEl?: HTMLElement;
  private canvas?: HTMLElement;
  private svg?: SVGSVGElement;
  private messageEl?: HTMLElement;
  private tabsEl?: HTMLElement;
  /** Outline view (XMind's "Outliner"): shown instead of the canvas while on. */
  private outlineEl?: HTMLElement;
  private outlineOn = false;
  private outlineFocus?: string;
  private sidebarEl?: HTMLElement;
  private stageEl?: HTMLElement;
  private nodesEl?: HTMLElement;
  private zoomEl?: HTMLElement;
  private sidebarBtn?: HTMLElement;
  private input?: CanvasInput;
  private resizeObserver?: ResizeObserver;
  private statusObserver?: ResizeObserver;

  private wb?: Workbook;
  private stack?: EditCommandStack;
  private controller?: EditorController;
  private selection = new Selection();
  private offStack?: () => void;
  private offSelection?: () => void;
  private layout?: LayoutResult;
  private sheetId = '';
  private modelVersion = 0;
  /** Puts back the real title of a topic whose edit is previewed (set while an inline edit is open). */
  /** Puts the title of the topic in the middle of an edit back / the typed text again (see startInlineEdit). */
  private editPreview: { revert(): void; apply(): void } | undefined;
  /** True while a layout only previews the text of an edit: no sidebar rebuild, no font download. */
  private previewing = false;
  /** The topic whose text sits under the inline editor (its own text is hidden while it is edited). */
  private editingId: string | undefined;
  private previewFrame: number | undefined;
  private renderedVersion = -1;
  private pendingFit = true;
  private objectSel?: ObjectSelection;
  private relationFrom?: string;
  private editor?: InlineEditorHandle;
  private brainstorm?: BrainstormUiHandle;
  private drag?: DragState;
  private audio?: { id: string; el: HTMLAudioElement; url: string };
  private internalClip?: ClipboardPayload;

  private openFile: TFile | null = null;
  private pendingSheet?: string;
  private autosaveTimer: number | undefined;
  private inflight?: Promise<boolean>;
  private writing = false;
  private lastWritten?: Uint8Array;
  private externalQueue: Promise<void> = Promise.resolve();

  constructor(
    leaf: WorkspaceLeaf,
    private readonly ctx: MapWeaverContext,
  ) {
    super(leaf);
    this.renderer = createSheetRenderer(activeDocument);
    this.save = new SaveController({ warnOnExternalChange: ctx.settings.warnOnExternalChange });
  }

  // ---------------------------------------------------------------- Obsidian view API

  getViewType(): string {
    return VIEW_TYPE;
  }

  override getIcon(): string {
    return 'network';
  }

  override canAcceptExtension(extension: string): boolean {
    return extension.toLowerCase() === EXTENSION;
  }

  override getState(): Record<string, unknown> {
    return { ...super.getState(), sheet: this.sheetId || undefined };
  }

  override async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const s = state as { sheet?: unknown } | null;
    if (s && typeof s.sheet === 'string') this.pendingSheet = s.sheet;
    await super.setState(state, result);
  }

  /** `openFile(file, { eState: { sheet: "Title" } })` from embeds selects a sheet by id or title. */
  override setEphemeralState(state: unknown): void {
    super.setEphemeralState(state);
    const s = state as { sheet?: unknown } | null;
    if (s && typeof s.sheet === 'string') {
      if (this.wb) this.selectSheetByName(s.sheet);
      else this.pendingSheet = s.sheet;
    }
  }

  override onPaneMenu(menu: Menu, source: string): void {
    super.onPaneMenu(menu, source);
    menu.addItem((i) => i.setTitle(t('cmd.save')).setIcon('save').onClick(() => void this.saveNow(true)));
    menu.addItem((i) => i.setTitle(t('menu.exportPng')).setIcon('image').onClick(() => void this.exportAs('png')));
  }

  override async onOpen(): Promise<void> {
    const el = this.contentEl;
    el.empty();
    el.addClass('mw-root');
    el.setAttribute('data-plugin-id', 'map-weaver');
    // Like XMind: the toolbar, the sheet tabs and the status bar float on the canvas; the sidebar sits beside it.
    const stage = el.createDiv({ cls: 'mw-stage' });
    this.stageEl = stage;
    stage.toggleClass('mw-dots', dotGrid);
    this.toolbar = this.buildToolbar(stage);
    this.buildStatusBar(stage);
    for (const sel of ['.mw-toolbar', '.mw-statusbar']) {
      const bar = stage.querySelector<HTMLElement>(sel);
      if (bar) makeDraggable(bar, bar);
    }
    const canvas = stage.createDiv({ cls: 'mw-canvas' });
    canvas.tabIndex = 0;
    this.canvas = canvas;
    const svg = activeDocument.createElementNS(SVG_NS, 'svg');
    svg.classList.add('mw-svg');
    svg.setAttribute('preserveAspectRatio', 'xMinYMin meet');
    canvas.appendChild(svg);
    this.svg = svg;
    this.messageEl = canvas.createDiv({ cls: 'mw-status', text: t('error.loading') });
    this.outlineEl = stage.createDiv({ cls: 'mw-outline' });
    this.outlineEl.hide();
    this.tabsEl = stage.createDiv({ cls: 'mw-sheet-tabs' });
    makeDraggable(this.tabsEl, this.tabsEl);
    this.sidebarEl = el.createDiv({ cls: 'mw-sidebar', attr: { 'aria-label': t('sidebar.title') } });
    this.setSidebar(sidebarOpen);

    this.input = new CanvasInput(canvas, this.viewport, {
      viewportChanged: () => {
        this.editor?.commit();
        this.applyViewport();
      },
      onClick: (hit, mods) => this.onClick(hit, mods),
      onDoubleClick: (hit, x, y) => this.onDoubleClick(hit, x, y),
      onContextMenu: (hit, x, y) => this.onContextMenu(hit, x, y),
      canDrag: (hit, type) => this.canDrag(hit, type),
      dragStart: (hit) => this.dragStart(hit),
      dragMove: (dx, dy, cx, cy) => this.dragMove(dx, dy, cx, cy),
      dragEnd: (cx, cy, mods) => this.dragEnd(cx, cy, mods),
      dragCancel: () => this.dragCancel(),
    });
    this.registerDomEvent(canvas, 'keydown', (e) => this.onKeyDown(e));
    this.registerDomEvent(canvas, 'pointerdown', () => {
      if (!this.editor?.isOpen) canvas.focus({ preventScroll: true });
    });
    this.registerDomEvent(canvas, 'copy', (e) => this.onCopy(e, false));
    this.registerDomEvent(canvas, 'cut', (e) => this.onCopy(e, true));
    this.registerDomEvent(canvas, 'paste', (e) => this.onPaste(e));

    this.resizeObserver = new ResizeObserver(() => this.onResize());
    this.resizeObserver.observe(canvas);
    // the sheet tabs end before the status bar, whatever its width is
    const bar = stage.querySelector<HTMLElement>('.mw-statusbar');
    if (bar) {
      this.statusObserver = new ResizeObserver(() => stage.setCssProps({ '--mw-status-w': `${bar.offsetWidth}px` }));
      this.statusObserver.observe(bar);
    }

    this.registerEvent(this.app.vault.on('modify', (f) => { if (f instanceof TFile) this.onVaultModify(f); }));
    this.registerEvent(this.app.workspace.on('css-change', () => this.wb && this.relayout()));
  }

  override async onClose(): Promise<void> {
    this.stopAudio();
    await this.flush();
    this.teardownSession();
    this.input?.destroy();
    this.resizeObserver?.disconnect();
    this.statusObserver?.disconnect();
    this.renderer.dispose();
  }

  override async onLoadFile(file: TFile): Promise<void> {
    this.openFile = file;
    await this.loadFromDisk(file, false);
  }

  override async onUnloadFile(file: TFile): Promise<void> {
    await this.flush();
    this.teardownSession();
    this.wb = undefined;
    this.layout = undefined;
    void file;
  }

  // ---------------------------------------------------------------- loading

  private async loadFromDisk(file: TFile, keepView: boolean): Promise<boolean> {
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await this.app.vault.readBinary(file));
    } catch (e) {
      console.error('[map-weaver] reading file failed', file.path, e);
      this.showError(errorMessage(e), file);
      return false;
    }
    let wb: Workbook;
    try {
      wb = readWorkbook(bytes);
      if (wb.sheets.length === 0) throw new Error('The file contains no sheets.');
    } catch (e) {
      console.error('[map-weaver] parsing file failed', file.path, e);
      this.showError(errorMessage(e), file);
      return false;
    }
    this.setWorkbook(wb, keepView);
    this.save.loaded();
    this.updateStatus();
    return true;
  }

  private setWorkbook(wb: Workbook, keepView: boolean): void {
    this.teardownSession();
    this.wb = wb;
    this.stack = createCommandStack(wb);
    this.selection = new Selection();
    this.objectSel = undefined;
    this.relationFrom = undefined;
    const prevSheet = this.sheetId;
    const want = this.pendingSheet ?? (keepView ? prevSheet : wb.activeSheetId);
    this.pendingSheet = undefined;
    this.sheetId = this.resolveSheetId(wb, want);
    if (!keepView) this.viewports.clear();
    this.offStack = this.stack.onChange((ids) => this.onModelChange(ids));
    this.offSelection = this.selection.onChange(() => this.onSelectionChange());
    this.controller = new EditorController({
      stack: this.stack,
      getSheetId: () => this.sheetId,
      selection: this.selection,
      keymap: this.ctx.keymap,
      lang: getLang(),
      neighbor,
      callbacks: {
        getLayout: () => this.requireLayout(),
        requestRender: () => this.requestRender(),
        startInlineEdit: (id, opts) => this.startInlineEdit(id, opts),
        openNoteEditor: (id) => this.openNoteEditor(id),
        openTaskEditor: (id) => this.openTaskEditor(id),
        openLinkPicker: (id) => this.openLinkPicker(id),
        notify: (m) => new Notice(m),
        isEditing: () => !!this.editor?.isOpen || !!this.brainstorm,
      },
    });
    this.messageEl?.hide();
    this.setSvgVisible(true);
    this.pendingFit = !keepView || !this.viewports.has(this.sheetId);
    this.renderTabs();
    if (this.outlineOn) this.renderOutlineNow();
    this.relayout();
    this.updateTools();
    this.canvasFocusSoon();
  }

  private resolveSheetId(wb: Workbook, want: string | undefined): string {
    const byId = wb.sheets.find((s) => s.id === want);
    if (byId) return byId.id;
    const byTitle = wb.sheets.find((s) => s.title === want);
    return (byTitle ?? wb.sheets[0]!).id;
  }

  private teardownSession(): void {
    this.stopAudio();
    this.brainstorm?.close();
    this.brainstorm = undefined;
    // Detach first: the close callbacks of a stale editor must not touch the new session.
    const editor = this.editor;
    this.editor = undefined;
    editor?.close();
    this.offStack?.();
    this.offSelection?.();
    this.offStack = undefined;
    this.offSelection = undefined;
    this.clearAutosave();
    this.dragCancel();
  }

  private setSvgVisible(v: boolean): void {
    if (this.svg) this.svg.style.display = v ? '' : 'none';
  }

  /** Readable error state instead of an empty pane. */
  private showError(message: string, file: TFile): void {
    this.teardownSession();
    this.wb = undefined;
    this.stack = undefined;
    this.controller = undefined;
    this.layout = undefined;
    this.setSvgVisible(false);
    this.tabsEl?.empty();
    const m = this.messageEl;
    if (!m) return;
    m.empty();
    m.removeClass('mw-status');
    m.addClass('mw-error');
    m.show();
    m.createEl('h3', { text: t('error.title') });
    m.createEl('p', { text: `${file.path}: ${message}` });
    m.createEl('p', { text: t('error.hint'), cls: 'mw-status' });
    m.createEl('button', { text: t('error.retry') }).addEventListener('click', () => void this.loadFromDisk(file, false));
    this.save.loaded();
    this.updateStatus();
    this.updateTools();
  }

  // ---------------------------------------------------------------- rendering

  private requireLayout(): LayoutResult {
    if (!this.layout) throw new Error('The map has not been laid out yet');
    return this.layout;
  }

  /** Cheap path for selection changes; full relayout when the model changed. */
  private requestRender(): void {
    if (!this.wb) return;
    if (this.modelVersion !== this.renderedVersion) this.relayout();
    else this.paintSelection();
  }

  private currentSheet() {
    return findSheet(this.wb!, this.sheetId);
  }

  private relayout(): void {
    const wb = this.wb;
    const svg = this.svg;
    // the canvas is hidden behind the outline (0x0): lay out and fit when the map comes back
    if (!wb || !svg || this.outlineOn) return;
    try {
      const sheet = this.currentSheet();
      const dark = isDarkTheme();
      const resolveResource = (p: string): Uint8Array | undefined => wb.attachments.get(p);
      this.renderer.prepare(wb, sheet, { resolveResource, dark });
      const { result, warnings } = layoutSheetWithWarnings(sheet, { ...DEFAULT_LAYOUT_OPTIONS, measure: this.renderer.measure });
      this.layout = result;
      if (warnings.length && this.openFile) {
        const names = [...new Set(warnings)].join(', ');
        this.ctx.noticeOnce(`structure:${this.openFile.path}`, t('notice.unknownStructure', { names }));
      }
      this.renderer.render(svg, wb, sheet, result, { resolveResource, readOnly: false, dark });
      this.renderedVersion = this.modelVersion;
      this.paintSurface(sheet.theme?.roles.map?.properties['svg:fill']);
      this.messageEl?.hide();
      this.applyInitialView();
      this.applyViewport();
      this.paintSelection();
      if (this.editingId) svg.querySelector(`.mw-topic[data-topic-id="${CSS.escape(this.editingId)}"]`)?.classList.add('mw-editing');
      if (!this.previewing) {
        this.renderSidebarNow();
        this.loadFontsThenRelayout(svg);
      }
    } catch (e) {
      console.error('[map-weaver] render failed', e);
      this.renderFailed(e);
    }
  }

  /** Fetches known web fonts the map uses (if the user allowed it) and lays out again once they arrived. */
  private loadFontsThenRelayout(svg: SVGSVGElement): void {
    if (!this.ctx.settings.loadWebFonts) return;
    const families = usedFamilies(svg);
    if (!missingWebFonts(families).length) return;
    void loadWebFonts(families).then((loaded) => {
      if (loaded && this.svg === svg) this.relayout();
    });
  }

  private renderFailed(e: unknown): void {
    const m = this.messageEl;
    if (!m) return;
    m.empty();
    m.removeClass('mw-status');
    m.addClass('mw-error');
    m.createEl('p', { text: t('error.render', { reason: errorMessage(e) }) });
    m.show();
  }

  private applyInitialView(): void {
    if (!this.pendingFit || !this.layout) return;
    const size = this.canvasSize();
    if (size.width <= 0 || size.height <= 0) return; // hidden tab: ResizeObserver retries
    const saved = this.viewports.get(this.sheetId);
    if (saved) Object.assign(this.viewport, saved);
    else this.viewport.fit(this.layout.bounds, size.width, size.height);
    this.pendingFit = false;
  }

  private canvasSize(): { width: number; height: number } {
    const c = this.canvas;
    return { width: c?.clientWidth ?? 0, height: c?.clientHeight ?? 0 };
  }

  private applyViewport(): void {
    const { width, height } = this.canvasSize();
    // status bar texts (topic count, zoom) must show even while the canvas has no size yet
    this.updateCounts();
    if (!this.svg || width <= 0 || height <= 0) return;
    this.svg.setAttribute('viewBox', this.viewport.viewBox(width, height));
    // the dot grid lies on the map: it moves and zooms with it (24 map px apart)
    const step = 24 * this.viewport.scale;
    css(this.svg, { '--mw-dot-step': `${step}px`, '--mw-dot-x': `${-this.viewport.x * this.viewport.scale}px`, '--mw-dot-y': `${-this.viewport.y * this.viewport.scale}px` });
    this.viewports.set(this.sheetId, { x: this.viewport.x, y: this.viewport.y, scale: this.viewport.scale });
    this.updateCounts();
  }

  override onResize(): void {
    if (this.pendingFit && this.layout) this.applyInitialView();
    this.applyViewport();
  }

  private paintSelection(): void {
    if (!this.svg) return;
    this.renderer.setSelection(this.svg, this.selection.ids);
    for (const e of Array.from(this.svg.querySelectorAll('[data-rel-id], [data-boundary-id], [data-summary-id], [data-zone-id]'))) {
      const sel = this.objectSel;
      const id = e.getAttribute('data-rel-id') ?? e.getAttribute('data-boundary-id') ?? e.getAttribute('data-summary-id') ?? e.getAttribute('data-zone-id');
      e.classList.toggle('mw-selected', !!sel && sel.id === id);
    }
  }

  private onSelectionChange(): void {
    this.requestRender();
    this.updateTools();
    this.updateCounts();
    this.renderSidebarNow();
    const id = this.selection.primary;
    const placed = id ? this.layout?.topics.get(id) : undefined;
    const { width, height } = this.canvasSize();
    // no reveal while the outline hides the canvas (0x0)
    if (placed && !this.editor?.isOpen && !this.outlineOn && width > 0 && height > 0) {
      const before = `${this.viewport.x},${this.viewport.y}`;
      this.viewport.reveal(placed.rect, width, height);
      if (before !== `${this.viewport.x},${this.viewport.y}`) this.applyViewport();
    }
  }

  private onModelChange(_changed: string[]): void {
    this.modelVersion += 1;
    // the active sheet may be gone (undo of "add sheet"): repoint before anything reads it
    if (this.wb && !this.wb.sheets.some((s) => s.id === this.sheetId)) this.sheetId = this.wb.sheets[0]?.id ?? '';
    if (this.outlineOn) this.renderOutlineNow();
    if (this.save.markDirty()) this.scheduleAutosave();
    this.updateStatus();
    this.updateTools();
    // Commands issued by toolbar / menus do not call requestRender themselves.
    queueMicrotask(() => {
      if (!this.wb || this.modelVersion === this.renderedVersion) return;
      this.renderTabs();
      this.relayout();
    });
  }

  // ---------------------------------------------------------------- toolbar, tabs, status

  private buildToolbar(parent: HTMLElement): ToolbarHandle {
    const run = (id: string) => (): void => {
      this.controller?.run(id);
    };
    const tb = buildToolbar(parent, [
      { id: 'child', icon: 'corner-down-right', label: t('toolbar.addChild'), onClick: run(CMD.addChild) },
      { id: 'sibling', icon: 'arrow-down', label: t('toolbar.addSibling'), onClick: run(CMD.addSibling) },
      { id: 'relationship', icon: 'spline', label: t('toolbar.relationship'), onClick: () => this.startRelationship() },
      { id: 'boundary', icon: 'brackets', label: t('toolbar.boundary'), onClick: run(CMD.addBoundary) },
      { id: 'zone', icon: 'frame', label: t('toolbar.zone'), onClick: () => this.addZoneHere() },
      { id: 'summary', icon: 'braces', label: t('toolbar.summary'), onClick: run(CMD.addSummary) },
      { sep: true },
      { id: 'marker', icon: 'smile-plus', label: t('toolbar.marker'), onClick: (b) => this.openMarkers(b) },
      { id: 'note', icon: 'sticky-note', label: t('toolbar.note'), onClick: run(CMD.editNote) },
      { id: 'task', icon: 'clipboard-check', label: t('toolbar.task'), onClick: run(CMD.editTask) },
      { id: 'link', icon: 'link', label: t('toolbar.link'), onClick: run(CMD.editLink) },
      { id: 'structure', icon: 'network', label: t('toolbar.structure'), onClick: (b) => this.openStructureMenu(b) },
      { id: 'style', icon: 'palette', label: t('toolbar.style'), onClick: (b) => this.openStyle(b) },
      { sep: true },
      { id: 'brainstorm', icon: 'lightbulb', label: t('toolbar.brainstorm'), onClick: () => this.toggleBrainstorm() },
      { id: 'gantt', icon: 'gantt-chart', label: t('toolbar.gantt'), onClick: () => this.openGantt() },
      { id: 'outline', icon: 'list-tree', label: t('toolbar.outline'), onClick: () => this.toggleOutline() },
      { sep: true },
      { id: 'undo', icon: 'undo-2', label: t('toolbar.undo'), onClick: run(CMD.undo) },
      { id: 'redo', icon: 'redo-2', label: t('toolbar.redo'), onClick: run(CMD.redo) },
      { sep: true },
      { id: 'export', icon: 'download', label: t('toolbar.export'), onClick: (b) => this.openExportMenu(b) },
      { id: 'save', icon: 'save', label: t('toolbar.save'), onClick: () => void this.saveNow(true) },
    ]);
    return tb;
  }

  /** Bottom right: save state, topic count, zoom, fit, sidebar switch. */
  private buildStatusBar(parent: HTMLElement): void {
    const bar = parent.createDiv({ cls: 'mw-statusbar' });
    this.statusEl = bar.createSpan({ cls: 'mw-status', attr: { role: 'status' } });
    this.nodesEl = bar.createSpan({ cls: 'mw-statusbar-item' });
    const zoom = bar.createEl('button', { cls: 'mw-statusbar-item mw-statusbar-zoom', attr: { type: 'button', 'aria-label': t('status.zoom'), title: t('status.zoom') } });
    zoom.addEventListener('click', () => this.openZoomMenu(zoom));
    zoom.addEventListener('mousedown', (e) => e.preventDefault());
    this.zoomEl = zoom;
    const fit = bar.createEl('button', { cls: 'clickable-icon', attr: { type: 'button', 'aria-label': t('toolbar.fit'), title: t('toolbar.fit') } });
    setIcon(fit, 'maximize');
    fit.addEventListener('click', () => this.fit());
    fit.addEventListener('mousedown', (e) => e.preventDefault());
    const sb = bar.createEl('button', { cls: 'clickable-icon', attr: { type: 'button', 'aria-label': t('sidebar.toggle'), title: t('sidebar.toggle') } });
    setIcon(sb, 'panel-right');
    sb.addEventListener('click', () => this.setSidebar(!sidebarOpen));
    sb.addEventListener('mousedown', (e) => e.preventDefault());
    this.sidebarBtn = sb;
  }

  /** The floating bars take the colour of the map's background (white in most XMind themes), with matching text. */
  private paintSurface(fill: string | undefined): void {
    const stage = this.stageEl;
    if (!stage) return;
    const m = fill && /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(fill.trim());
    if (!m) {
      // no background in the file: XMind shows white paper
      // (white and dark text are the defaults of .mw-stage in styles.css)
      stage.style.removeProperty('--mw-surface');
      stage.style.removeProperty('--mw-surface-text');
      return;
    }
    const n = parseInt(m[1]!, 16);
    const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
    stage.style.setProperty('--mw-surface', `#${m[1]}`);
    stage.style.setProperty('--mw-surface-text', lum > 0.5 ? '#1f1f1f' : '#f2f2f2');
  }

  private setSidebar(open: boolean): void {
    sidebarOpen = open;
    this.sidebarEl?.toggleClass('is-open', open);
    this.sidebarBtn?.toggleClass('is-active', open);
    this.sidebarBtn?.setAttribute('aria-pressed', String(open));
    if (open) this.renderSidebarNow();
    // the canvas just changed its width
    window.requestAnimationFrame(() => this.applyViewport());
  }

  private updateCounts(): void {
    if (this.nodesEl) {
      const total = this.wb ? this.countTopics(this.currentSheet().rootTopic) : 0;
      this.nodesEl.setText(this.wb ? t('status.nodes', { n: this.selection.ids.length, total }) : '');
    }
    this.zoomEl?.setText(`${Math.round(this.viewport.scale * 100)}%`);
  }

  private countTopics(t0: { children: { attached: unknown[]; detached: unknown[]; callout: unknown[]; summary: unknown[] } }): number {
    let n = 1;
    const kids = [...t0.children.attached, ...t0.children.detached, ...t0.children.callout, ...t0.children.summary] as Array<typeof t0>;
    for (const k of kids) n += this.countTopics(k);
    return n;
  }

  /** Switches between the map and the outline view of the current sheet. */
  toggleOutline(): void {
    if (!this.wb) return;
    this.outlineOn = !this.outlineOn;
    this.canvas?.toggle(!this.outlineOn);
    this.outlineEl?.toggle(this.outlineOn);
    this.toolbar?.setPressed('outline', this.outlineOn);
    this.updateTools();
    if (this.outlineOn) this.renderOutlineNow();
    else {
      this.modelVersion += 1; // the map was not laid out while hidden
      this.requestRender();
    }
  }

  private renderOutlineNow(): void {
    const host = this.outlineEl;
    if (!host || !this.wb || !this.outlineOn) return;
    // keep the caret in the title being edited when another edit redraws the outline
    const active = host.ownerDocument.activeElement;
    const forced = this.outlineFocus;
    const focus = forced ?? (active && host.contains(active) ? active.getAttribute('data-topic-id') ?? undefined : undefined);
    this.outlineFocus = undefined;
    // where the caret sits in that title, so a redraw does not move it to the end
    const sel = host.ownerDocument.getSelection();
    const caret = !forced && focus && active && host.contains(active) && sel?.anchorNode && active.contains(sel.anchorNode) ? sel.anchorOffset : undefined;
    // a title committed on blur after a sheet switch must still go to the sheet it was shown for
    const sid = this.sheetId;
    renderOutline(host, this.currentSheet(), {
      rename: (id, title) => this.exec(() => rename(sid, id, title)),
      fold: (id, folded) => this.exec(() => setFolded(sid, [id], folded)),
      addAfter: (id) => {
        const sheet = this.currentSheet();
        const cmd = id === sheet.rootTopic.id ? addChild(sid, id) : addSibling(sid, id);
        this.outlineFocus = cmd.topicId;
        this.exec(() => cmd);
        this.outlineFocus = undefined; // not consumed when the command failed
      },
      select: (id) => this.selection.select(id),
    }, focus, caret);
  }

  /** Gantt chart of the current sheet's planned tasks; its drags and the task window edit the plan. */
  openGantt(): void {
    if (!this.wb) return;
    const file = this.file;
    const sid = this.sheetId;
    new GanttModal(this.app, this.currentSheet().rootTopic, {
      shift: (id, days) => this.exec(() => shiftPlanned(sid, id, days)),
      resize: (id, patch) => this.exec(() => setPlans(sid, [{ id, patch }])),
      link: (pred, succ) => this.linkTasks(pred, succ),
      openTask: (id, done) => this.openTaskEditor(id, done),
      ...(file ? { saveImage: (markup: string, w: number, h: number) => void exportGanttImage(this.app, file, markup, w, h) } : {}),
    }).open();
  }

  private renderSidebarNow(): void {
    const host = this.sidebarEl;
    // onOpen opens the sidebar before the file is loaded: there is no workbook to show yet
    if (!host || !sidebarOpen || !this.wb) return;
    renderSidebar(host, this.sidebarModel(), SUPPORTED_STRUCTURES, {
      apply: (patch) => {
        const ids = this.targetIds();
        if (ids.length) this.exec(() => setStyleProps(this.sheetId, ids, patch));
      },
      setWidth: (px) => {
        const ids = this.targetIds();
        if (ids.length) this.exec(() => setCustomWidth(this.sheetId, ids, px));
      },
      setGridColumns: (n) => {
        const ids = [...new Set(this.targetIds().map((id) => this.gridHeadOf(id)?.id).filter((id): id is string => !!id))];
        if (ids.length) this.exec(() => setExtendedStyle(this.sheetId, ids, 'grid-number-of-columns', String(n)));
      },
      setStructure: (id) => {
        const ids = this.targetIds();
        if (ids.length) this.exec(() => setStructure(this.sheetId, ids, id));
      },
      close: () => this.setSidebar(false),
    }, (form) => branchIconPaths(form), {
      object: this.objectModel(),
      applyObject: (patch) => {
        const o = this.objectSel;
        if (!o) return;
        const target = o.kind === 'relationship' ? ({ kind: 'relationship', id: o.id } as const) : o.kind === 'boundary' && o.ownerId ? ({ kind: 'boundary', ownerId: o.ownerId, id: o.id } as const) : o.kind === 'summary' ? this.summaryTarget(o.id) : undefined;
        if (target) this.exec(() => setObjectStyle(this.sheetId, target, patch));
      },
      theme: {
        // a theme XMind saved has no id of its own, only the colour theme it came from
        current: this.currentSheet().theme?.id ?? this.currentSheet().theme?.colorThemeId ?? '',
        options: [
          { id: '', label: t('style.reset') },
          ...((): Array<{ id: string; label: string }> => {
            const th = this.currentSheet().theme;
            const key = th?.id ?? th?.colorThemeId;
            return th && !THEME_PRESETS.some((p) => p.theme.id === key) ? [{ id: key ?? 'file', label: t('sidebar.theme.file') }] : [];
          })(),
          ...THEME_PRESETS.map((p) => ({ id: p.theme.id ?? p.id, label: getLang() === 'de' ? (p.labelDe ?? p.label) : p.label })),
        ],
        set: (id) => {
          const preset = THEME_PRESETS.find((p) => p.theme.id === id);
          if (preset) this.exec(() => setTheme(this.sheetId, preset.theme));
          else if (id === '') this.exec(() => setTheme(this.sheetId, undefined));
          // the entry of the file's own theme: it is the current one, nothing to do
        },
      },
      map: {
        background: ((): string | undefined => {
          const f = this.currentSheet().theme?.roles['map']?.properties['svg:fill'];
          return typeof f === 'string' && /^#[0-9a-f]{6}/i.test(f) ? f.slice(0, 7) : undefined;
        })(),
        setBackground: (c) => this.exec(() => setMapBackground(this.sheetId, c)),
        rainbow: ((): boolean => {
          const v = this.currentSheet().theme?.roles['map']?.properties['multi-line-colors'];
          return typeof v === 'string' && v !== 'none' && v.trim() !== '';
        })(),
        // switching on takes the branch colours of the preset or XMind colour theme the sheet's theme came from (its
        // `color-list` is a different palette in XMind's themes), else XMind's rainbow colours
        setRainbow: (on) => {
          const th = this.currentSheet().theme;
          const key = th?.id ?? th?.colorThemeId;
          const own = THEME_PRESETS.find((p) => p.theme.id === key)?.theme.roles['map']?.properties['multi-line-colors'];
          const colors = typeof own === 'string' && own.trim() && own !== 'none' ? own : RAINBOW;
          this.exec(() => setMapProp(this.sheetId, 'multi-line-colors', on ? colors : 'none'));
        },
        tapered: this.currentSheet().theme?.roles['map']?.properties['line-tapered'] === 'tapered',
        setTapered: (on) => this.exec(() => setMapProp(this.sheetId, 'line-tapered', on ? 'tapered' : undefined)),
        alignByLevel: alignByLevelOf(this.currentSheet()),
        // switching off writes 'inactived' when the theme would turn it on, so the theme does not win
        setAlignByLevel: (on) => {
          const themeOn = this.currentSheet().theme?.roles['centralTopic']?.properties['alignment-by-level'] === 'actived';
          this.exec(() => setStyleProps(this.sheetId, [this.currentSheet().rootTopic.id], { 'alignment-by-level': on ? 'actived' : themeOn ? 'inactived' : null }));
        },
        gridColumns: ((root) => (this.isGridHead(root) ? gridColumns(root) : undefined))(this.currentSheet().rootTopic),
        setGridColumns: (n) => this.exec(() => setExtendedStyle(this.sheetId, [this.currentSheet().rootTopic.id], 'grid-number-of-columns', String(n))),
        legend: (this.currentSheet().extra['legend'] as { visibility?: string } | undefined)?.visibility === 'visible',
        setLegend: (on) => this.exec(() => setLegendVisible(this.sheetId, on)),
        dots: dotGrid,
        setDots: (on) => {
          dotGrid = on;
          this.stageEl?.toggleClass('mw-dots', on);
        },
      },
      setNumbering: (format, tiered, siblings) => {
        const ids = this.targetIds();
        // floating and detached topics have nothing to number: no empty entry on the undo stack
        if (this.wb && numberingTargets(this.currentSheet(), ids, siblings).length) this.exec(() => setNumbering(this.sheetId, ids, format ? { format, tiered } : undefined, siblings));
      },
      setNumberingSiblings: (on) => {
        numberingSiblings = on;
      },
    });
  }

  private summaryTarget(id: string): { kind: 'summary'; ownerId: string; id: string } | undefined {
    const ownerId = this.layout?.summaries.find((s) => s.id === id)?.ownerId;
    return ownerId ? { kind: 'summary', ownerId, id } : undefined;
  }

  /** Style of the selected boundary, summary or relationship (own style over the theme's), for the sidebar. */
  private objectModel(): ObjectModel | undefined {
    const o = this.objectSel;
    if (!o || !this.wb || o.kind === 'zone') return undefined;
    const sheet = this.currentSheet();
    let own: Record<string, unknown> | undefined;
    if (o.kind === 'relationship') own = sheet.relationships.find((r) => r.id === o.id)?.style?.properties;
    else {
      const ownerId = o.kind === 'boundary' ? o.ownerId : this.layout?.summaries.find((s) => s.id === o.id)?.ownerId;
      const owner = ownerId ? findTopic(sheet, ownerId) : undefined;
      own = (o.kind === 'boundary' ? owner?.boundaries.find((b) => b.id === o.id) : owner?.summaries.find((s) => s.id === o.id))?.style?.properties;
    }
    const themed = sheet.theme?.roles[o.kind]?.properties ?? {};
    const get = (k: string): string | undefined => {
      const v = own?.[k] ?? themed[k];
      return v === undefined || v === 'inherited' ? undefined : typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? String(v) : JSON.stringify(v);
    };
    const hex = (c: string | undefined, fallback: string): string => (c && /^#[0-9a-f]{6}/i.test(c) ? c.slice(0, 7) : fallback);
    const pt = (v: string | undefined, fallback: number): number => {
      const n = parseFloat(v ?? '');
      return Number.isFinite(n) ? n : fallback;
    };
    const rawPattern = get('line-pattern') ?? 'solid';
    const color = hex(get('line-color'), '#4d86db');
    return {
      kind: o.kind,
      lineColor: color,
      lineWidthPt: pt(get('line-width'), 2),
      linePattern: rawPattern,
      shape: (get('shape-class') ?? '').split('.').pop() ?? '',
      fill: hex(get('svg:fill'), color),
      opacityPct: Math.round((Number.isFinite(parseFloat(get('svg:opacity') ?? '')) ? parseFloat(get('svg:opacity') as string) : 0.2) * 100),
      hasFill: o.kind === 'boundary',
    };
  }

  /** The grid a topic belongs to: the topic itself when it is the head, else the head it is a cell of (so a selected cell shows the columns too). */
  private gridHeadOf(id: string): Topic | undefined {
    const sheet = this.currentSheet();
    const topic = findTopic(sheet, id);
    if (!topic) return undefined;
    if (this.isGridHead(topic)) return topic;
    const parent = parentOf(sheet, id);
    return parent && this.isGridHead(parent) && parent.children.attached.some((c) => c.id === id) ? parent : undefined;
  }

  /** The topic that lays its children out as a grid: the root, or a branch with its own grid structure. */
  private isGridHead(topic: Topic): boolean {
    const sheet = this.currentSheet();
    const eff = effectiveStructure(sheet, topic.id);
    return isGridStructure(eff) && (topic.structureClass === eff || sheet.rootTopic.id === topic.id);
  }

  /** Effective format of the primary selected topic (file style, theme and defaults), not only its own style. */
  private sidebarModel(): SidebarModel | undefined {
    if (!this.wb) return undefined;
    const id = this.selection.primary;
    const topic = id ? findTopic(this.currentSheet(), id) : undefined;
    const placed = id ? this.layout?.topics.get(id) : undefined;
    if (!topic || !placed) return undefined;
    const st = resolveTopicStyle(this.wb, this.currentSheet(), topic, placed.role, isDarkTheme());
    const own = topic.style?.properties ?? {};
    const hex = (c: string): string => this.cssToHex(c);
    const pt = (px: number): number => Math.round(px * 0.75 * 10) / 10;
    const firstFamily = (st.fontFamily.split(',')[0] ?? '').trim().replace(/^["']|["']$/g, '');
    return {
      title: topic.title.split('\n')[0] ?? '',
      fontFamily: firstFamily,
      fontSizePt: pt(st.fontSize),
      bold: st.fontWeight === 'bold' || Number(st.fontWeight) >= 600,
      italic: st.fontStyle === 'italic',
      strike: st.textDecoration.includes('line-through'),
      underline: st.textDecoration.includes('underline'),
      textAlign: st.textAlign,
      textTransform: st.textTransform,
      fillPattern: String(own['fill-pattern'] ?? (st.fill === null ? 'none' : st.handDrawn ? 'solid-hand-drawn' : 'solid')),
      borderPattern: String(own['border-line-pattern'] ?? 'solid'),
      linePattern: String(own['line-pattern'] ?? (st.linePattern === 'dashed' ? 'dash' : st.linePattern === 'dotted' ? 'dot' : st.linePattern)),
      // the central topic carries no numbering itself: it numbers its main topics, so the sidebar shows theirs
      numberingFormat: numberingOf(topic, this.currentSheet().rootTopic.id)?.format ?? 'none',
      numberingTiered: numberingOf(topic, this.currentSheet().rootTopic.id)?.tiered === true,
      numberingSiblings,
      gridColumns: ((head) => (head ? gridColumns(head) : undefined))(this.gridHeadOf(topic.id)),
      arrowEnd: st.arrowEnd.split('.').pop() ?? 'none',
      arrowBegin: st.arrowBegin.split('.').pop() ?? 'none',
      tapered: st.tapered,
      textColor: hex(st.textColor),
      fill: st.fill === null ? null : hex(st.fill),
      shape: st.shape === 'doubleUnderline' ? 'underline' : st.shape,
      borderColor: st.borderColor === null ? null : hex(st.borderColor),
      borderWidthPt: pt(st.borderWidth),
      lineColor: hex(st.lineColor),
      lineWidthPt: pt(st.lineWidth),
      lineClass: st.lineClass ?? String(own['line-class'] ?? '').split('.').pop() ?? 'curve',
      structure: topic.structureClass,
      effectiveStructure: effectiveStructure(this.currentSheet(), topic.id),
      width: topic.customWidth,
      opacityPct: Math.round(st.opacity * 100),
      alignByLevel: topic.id === this.currentSheet().rootTopic.id ? own['alignment-by-level'] === 'actived' : undefined,
    };
  }

  /** Resolves any CSS colour (also var(...)) to #rrggbb for <input type="color">. */
  private cssToHex(c: string): string {
    const probe = this.contentEl.createSpan();
    probe.style.color = c;
    const rgb = getComputedStyle(probe).color;
    probe.remove();
    const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(rgb);
    if (!m) return '#000000';
    return `#${[m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`;
  }

  private updateTools(): void {
    const tb = this.toolbar;
    if (!tb) return;
    const live = !!this.wb;
    // map-only tools need the canvas, which the outline hides
    const onMap = live && !this.outlineOn;
    for (const id of ['child', 'sibling', 'relationship', 'boundary', 'zone', 'summary', 'marker', 'note', 'task', 'link', 'structure', 'style', 'brainstorm', 'export']) tb.setDisabled(id, !onMap);
    for (const id of ['save', 'gantt', 'outline']) tb.setDisabled(id, !live);
    tb.setDisabled('undo', !live || !this.stack?.canUndo());
    tb.setDisabled('redo', !live || !this.stack?.canRedo());
    tb.setPressed('brainstorm', !!this.brainstorm);
    tb.setPressed('relationship', !!this.relationFrom);
  }

  private updateStatus(): void {
    const el = this.statusEl;
    if (!el) return;
    const key = { clean: 'status.saved', dirty: 'status.unsaved', saving: 'status.saving', error: 'status.error', conflict: 'status.conflict' } as const;
    el.setText(this.wb ? t(key[this.save.state]) : '');
    el.toggleClass('mod-warning', this.save.state === 'error' || this.save.state === 'conflict');
  }

  private renderTabs(): void {
    const wb = this.wb;
    if (!wb || !this.tabsEl) return;
    renderSheetTabs(
      this.tabsEl,
      wb.sheets.map((s) => ({ id: s.id, title: s.title })),
      this.sheetId,
      {
        select: (id) => this.switchSheet(id),
        add: () => this.addNewSheet(),
        menu: (id, x, y) => this.sheetMenu(id, x, y),
      },
    );
  }

  private switchSheet(id: string): void {
    this.stopAudio();
    if (!this.wb || id === this.sheetId || !this.wb.sheets.some((s) => s.id === id)) return;
    this.editor?.close();
    this.selection.clear();
    this.objectSel = undefined;
    this.sheetId = id;
    this.wb.activeSheetId = id;
    this.pendingFit = true;
    this.renderTabs();
    if (this.outlineOn) this.renderOutlineNow();
    this.modelVersion += 1; // forces a relayout of the other sheet
    this.relayout();
    this.updateTools();
  }

  private selectSheetByName(name: string): void {
    const s = this.wb?.sheets.find((x) => x.id === name) ?? this.wb?.sheets.find((x) => x.title.toLowerCase() === name.toLowerCase());
    if (s) this.switchSheet(s.id);
  }

  private addNewSheet(): void {
    if (!this.stack || !this.wb) return;
    const cmd = addSheet({ title: t('sheet.newTitle', { n: this.wb.sheets.length + 1 }) });
    this.stack.execute(cmd);
    this.switchSheet(cmd.sheetId);
  }

  private sheetMenu(id: string, x: number, y: number): void {
    const wb = this.wb;
    const stack = this.stack;
    if (!wb || !stack) return;
    const idx = wb.sheets.findIndex((s) => s.id === id);
    const sheet = wb.sheets[idx];
    if (!sheet) return;
    const menu = new Menu();
    menu.addItem((i) =>
      i
        .setTitle(t('sheet.rename'))
        .setIcon('pencil')
        .onClick(() => new PromptModal(this.app, t('editor.sheetTitle'), sheet.title, (v) => v.trim() && stack.execute(renameSheet(id, v.trim()))).open()),
    );
    menu.addItem((i) =>
      i.setTitle(t('sheet.duplicate')).setIcon('copy').onClick(() => {
        const cmd = duplicateSheet(wb, id);
        stack.execute(cmd);
        this.switchSheet(cmd.sheetId);
      }),
    );
    menu.addItem((i) => i.setTitle(t('sheet.moveLeft')).setIcon('arrow-left').setDisabled(idx === 0).onClick(() => stack.execute(reorderSheet(id, idx - 1))));
    menu.addItem((i) => i.setTitle(t('sheet.moveRight')).setIcon('arrow-right').setDisabled(idx === wb.sheets.length - 1).onClick(() => stack.execute(reorderSheet(id, idx + 1))));
    menu.addSeparator();
    menu.addItem((i) =>
      i
        .setTitle(t('sheet.delete'))
        .setIcon('trash')
        .setWarning(true)
        .onClick(() => {
          if (wb.sheets.length <= 1) {
            new Notice(t('notice.lastSheet'));
            return;
          }
          const next = wb.sheets[idx + 1] ?? wb.sheets[idx - 1];
          if (id === this.sheetId && next) this.switchSheet(next.id);
          stack.execute(removeSheet(id));
          new Notice(t('notice.sheetDeleted'));
        }),
    );
    menu.showAtPosition({ x, y });
  }

  // ---------------------------------------------------------------- toolbar actions

  private targetIds(): string[] {
    const ids = [...this.selection.ids];
    return ids.length ? ids : this.wb ? [this.currentSheet().rootTopic.id] : [];
  }

  private openMarkers(anchor: HTMLElement): void {
    const stack = this.stack;
    if (!stack || !this.wb) return;
    const ids = this.targetIds();
    const first = ids[0] ? findTopic(this.currentSheet(), ids[0]) : undefined;
    openMarkerPicker({
      anchor,
      active: new Set((first?.markers ?? []).map((m) => m.markerId)),
      onToggle: (m) => this.exec(() => toggleMarker(this.sheetId, ids, m)),
      onClearAll: () => {
        const groups = new Set((first?.markers ?? []).map((m) => m.markerId.split('-')[0] ?? ''));
        for (const g of groups) if (g) this.exec(() => removeMarkerGroup(this.sheetId, ids, g));
      },
    });
  }

  private openStructureMenu(anchorEl: HTMLElement | undefined, at?: { x: number; y: number }): void {
    if (!this.wb) return;
    const ids = this.targetIds();
    const first = ids[0] ? findTopic(this.currentSheet(), ids[0]) : undefined;
    const current = first?.structureClass;
    const anchor = anchorEl ?? (at ? { x: at.x, y: at.y, doc: activeDocument } : undefined);
    if (!anchor) return;
    const effective = effectiveStructure(this.currentSheet(), ids[0] ?? '');
    openStructurePicker({
      anchor,
      structures: SUPPORTED_STRUCTURES,
      current: effective,
      inherit: { id: effective, text: t('menu.inheritStructure'), active: !current, onPick: () => this.exec(() => setStructure(this.sheetId, ids, undefined)) },
      onPick: (id) => this.exec(() => setStructure(this.sheetId, ids, id)),
    });
  }

  private showMenu(menu: Menu, anchor: HTMLElement | undefined, at?: { x: number; y: number }): void {
    if (at) menu.showAtPosition(at);
    else if (anchor) {
      const r = anchor.getBoundingClientRect();
      menu.showAtPosition({ x: r.left, y: r.bottom });
    }
  }

  private openStyle(anchor: HTMLElement): void {
    if (!this.wb) return;
    const ids = this.targetIds();
    const first = ids[0] ? findTopic(this.currentSheet(), ids[0]) : undefined;
    openStyleMenu({ anchor, current: { ...(first?.style?.properties ?? {}) }, apply: (patch) => this.exec(() => setStyleProps(this.sheetId, ids, patch)) });
  }

  private openExportMenu(anchor: HTMLElement): void {
    const menu = new Menu();
    menu.addItem((i) => i.setTitle(t('menu.exportPng')).setIcon('image').onClick(() => void this.exportAs('png')));
    menu.addItem((i) => i.setTitle(t('menu.exportSvg')).setIcon('file-code').onClick(() => void this.exportAs('svg')));
    menu.addItem((i) => i.setTitle(t('menu.exportMarkdown')).setIcon('file-text').onClick(() => void this.exportAs('markdown')));
    this.showMenu(menu, anchor);
  }

  /** Runs a model command from UI code; failures are shown, never swallowed. */
  private exec(make: () => Parameters<EditCommandStack['execute']>[0]): void {
    if (!this.stack) return;
    try {
      this.stack.execute(make());
    } catch (e) {
      console.error('[map-weaver] command failed', e);
      new Notice(errorMessage(e));
    }
  }

  private startRelationship(): void {
    const ids = this.selection.ids;
    if (ids.length === 2) {
      this.exec(() => addRelationship(this.sheetId, { end1Id: ids[0]!, end2Id: ids[1]! }));
      return;
    }
    if (ids.length !== 1) {
      new Notice(t('notice.relNeedTwo'));
      return;
    }
    this.relationFrom = ids[0];
    new Notice(t('notice.pickTarget'));
    this.updateTools();
  }

  async exportAs(kind: ExportKind): Promise<void> {
    if (!this.wb || !this.layout || !this.openFile) return;
    await exportSheet(this.app, this.openFile, this.wb, this.currentSheet(), this.layout, kind);
  }

  // ---------------------------------------------------------------- public commands (palette, hotkeys)

  /** Runs an editor command id of the interaction keymap. */
  runEditorCommand(id: string): boolean {
    if (!this.controller || this.editor?.isOpen || this.brainstorm) return false;
    return this.controller.run(id);
  }

  zoomBy(factor: number): void {
    const { width, height } = this.canvasSize();
    this.viewport.zoomAt(width / 2, height / 2, factor);
    this.applyViewport();
  }

  /** Dropdown of the zoom level: fixed steps and "fit to window". */
  private openZoomMenu(anchor: HTMLElement): void {
    const menu = new Menu();
    const current = Math.round(this.viewport.scale * 100);
    for (const pct of [25, 50, 75, 100, 125, 150, 200, 300]) {
      menu.addItem((i) => i.setTitle(`${pct} %`).setChecked(pct === current).onClick(() => this.zoomTo(pct / 100)));
    }
    menu.addSeparator();
    menu.addItem((i) => i.setTitle(t('toolbar.fit')).setIcon('maximize').onClick(() => this.fit()));
    const r = anchor.getBoundingClientRect();
    menu.showAtPosition({ x: r.left, y: r.top, overlap: true });
  }

  zoomTo(scale: number): void {
    const { width, height } = this.canvasSize();
    this.viewport.setScaleAt(width / 2, height / 2, scale);
    this.applyViewport();
  }

  zoomReset(): void {
    const { width, height } = this.canvasSize();
    this.viewport.setScaleAt(width / 2, height / 2, 1);
    this.applyViewport();
  }

  fit(): void {
    if (!this.layout) return;
    const { width, height } = this.canvasSize();
    this.viewport.fit(this.layout.bounds, width, height);
    this.applyViewport();
  }

  toggleBrainstorm(): void {
    if (!this.stack || !this.wb) return;
    if (this.brainstorm) {
      this.brainstorm.close();
      return;
    }
    this.editor?.close();
    const targetId = this.selection.primary ?? this.currentSheet().rootTopic.id;
    const topic = findTopic(this.currentSheet(), targetId);
    let session: BrainstormSession;
    try {
      session = new BrainstormSession({ stack: this.stack, sheetId: this.sheetId, targetId, durationMs: this.ctx.settings.brainstormMinutes * 60_000 });
    } catch (e) {
      console.error('[map-weaver] brainstorm could not start', e);
      new Notice(errorMessage(e));
      return;
    }
    this.brainstorm = openBrainstormUi({
      host: this.canvas!,
      session,
      targetTitle: topic?.title || t('link.untitled'),
      onIdea: (id) => {
        this.relayout();
        const placed = this.layout?.topics.get(id);
        if (placed) {
          const { width, height } = this.canvasSize();
          // keep the new idea above the overlay, which covers the lower part of the canvas
          this.viewport.reveal({ ...placed.rect, height: placed.rect.height + (height / this.viewport.scale) * 0.45 }, width, height);
          this.applyViewport();
        }
      },
      onEnd: (summary) => {
        this.brainstorm = undefined;
        new Notice(t('notice.brainstormDone', { count: summary.count }));
        this.modelVersion += 1;
        this.relayout();
        this.updateTools();
        this.canvasFocusSoon();
      },
    });
    this.updateTools();
  }

  // ---------------------------------------------------------------- keyboard and clipboard

  private onKeyDown(e: KeyboardEvent): void {
    if (!this.wb || this.editor?.isOpen || this.brainstorm) return;
    if (e.isComposing) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && !e.altKey) {
      const k = e.key;
      if (!e.shiftKey && (k === '=' || k === '+')) return this.consume(e, () => this.zoomBy(1.25));
      if (!e.shiftKey && (k === '-' || k === '_')) return this.consume(e, () => this.zoomBy(0.8));
      if (!e.shiftKey && k === '0') return this.consume(e, () => this.zoomReset());
      if (!e.shiftKey && k.toLowerCase() === 's') return this.consume(e, () => void this.saveNow(true));
    }
    if (e.key === 'Escape') {
      if (this.relationFrom || this.drag || this.objectSel) {
        this.relationFrom = undefined;
        this.objectSel = undefined;
        this.input?.abort();
        this.paintSelection();
        this.updateTools();
        return this.consume(e);
      }
      return;
    }
    if (this.objectSel && (e.key === 'Delete' || e.key === 'Backspace')) return this.consume(e, () => this.deleteObject(this.objectSel!));
    if (this.controller?.handleKeyDown(e)) {
      e.stopPropagation();
    }
  }

  private consume(e: Event, fn?: () => void): void {
    e.preventDefault();
    e.stopPropagation();
    fn?.();
  }

  private onCopy(e: ClipboardEvent, cut: boolean): void {
    if (!this.controller || this.editor?.isOpen || this.brainstorm || !e.clipboardData) return;
    const payload = cut ? this.controller.handleCut() : this.controller.handleCopy();
    if (!payload) return;
    e.clipboardData.setData(CLIPBOARD_MIME, payload.json);
    e.clipboardData.setData('text/plain', payload.text);
    this.internalClip = payload;
    e.preventDefault();
  }

  private onPaste(e: ClipboardEvent): void {
    if (!this.controller || this.editor?.isOpen || this.brainstorm || !e.clipboardData) return;
    const json = e.clipboardData.getData(CLIPBOARD_MIME);
    const text = e.clipboardData.getData('text/plain');
    if (this.controller.handlePaste({ ...(json ? { json } : {}), ...(text ? { text } : {}) })) e.preventDefault();
  }

  // ---------------------------------------------------------------- pointer handling

  private canvasPoint(clientX: number, clientY: number): { x: number; y: number } {
    const r = this.canvas!.getBoundingClientRect();
    return { x: clientX - r.left, y: clientY - r.top };
  }

  private onClick(hit: Hit, mods: PointerMods): void {
    const c = this.controller;
    if (!c || this.brainstorm) return;
    if (this.relationFrom && hit.kind === 'topic') {
      const from = this.relationFrom;
      this.relationFrom = undefined;
      if (hit.id !== from) this.exec(() => addRelationship(this.sheetId, { end1Id: from, end2Id: hit.id }));
      this.updateTools();
      return;
    }
    this.relationFrom = undefined;
    switch (hit.kind) {
      case 'topic':
        this.objectSel = undefined;
        c.pointerSelect(hit.id, mods);
        break;
      case 'fold':
        c.pointerToggleFold(hit.id);
        break;
      case 'indicator':
        c.pointerSelect(hit.id);
        this.onIndicator(hit.id, hit.indicator);
        break;
      case 'zone-fold': {
        const folded = this.currentSheet().zones.find((z) => z.id === hit.id)?.extra.folded === true;
        this.exec(() => setZoneFolded(this.sheetId, hit.id, !folded));
        break;
      }
      case 'relationship':
      case 'boundary':
      case 'summary':
      case 'zone-grip':
      case 'zone':
        this.selection.clear();
        this.objectSel = hit.kind === 'boundary' ? { kind: hit.kind, id: hit.id, ownerId: hit.ownerId } : { kind: hit.kind === 'zone-grip' ? 'zone' : hit.kind, id: hit.id };
        this.paintSelection();
        this.renderSidebarNow();
        break;
      case 'legend':
      case 'background':
        this.objectSel = undefined;
        c.pointerSelectNone();
        this.renderSidebarNow();
        break;
    }
    this.updateTools();
  }

  private onDoubleClick(hit: Hit, x: number, y: number): void {
    const c = this.controller;
    if (!c || this.brainstorm) return;
    if (hit.kind === 'topic') {
      const topic = findTopic(this.currentSheet(), hit.id);
      if (topic && formulaOf(topic) !== undefined) this.editFormula(topic);
      else c.pointerEdit(hit.id);
    }
    else if (hit.kind === 'relationship') this.renameRelationship(hit.id);
    else if (hit.kind === 'zone') this.renameZoneDialog(hit.id);
    else if (hit.kind === 'background') {
      const p = this.canvasPoint(x, y);
      c.createFloating(this.viewport.toSheet(p.x, p.y));
    }
  }

  private onIndicator(topicId: string, kind: string): void {
    const topic = this.wb ? findTopic(this.currentSheet(), topicId) : undefined;
    if (!topic) return;
    if (kind === 'note') this.openNoteEditor(topicId);
    else if (kind === 'link' || kind === 'topic-link') this.openHref(topic.href);
    else if (kind === 'audio') this.toggleAudio(topic);
  }

  /** Plays the recording of an audio note (click again to stop). */
  private toggleAudio(topic: Topic): void {
    const was = this.audio?.id;
    this.stopAudio();
    if (was === topic.id) return;
    const ext = (topic.extra.extensions as Array<{ provider?: unknown; resources?: unknown }> | undefined)?.find((e) => e?.provider === 'org.xmind.ui.audionotes');
    const src = Array.isArray(ext?.resources) ? String(ext.resources[0] ?? '').replace(/^xap:/, '') : '';
    const bytes = src ? this.wb?.attachments.get(src) : undefined;
    if (!bytes) {
      new Notice(t('notice.audioMissing'));
      return;
    }
    const types: Record<string, string> = { wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', webm: 'audio/webm', caf: 'audio/x-caf' };
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: types[src.split('.').pop()?.toLowerCase() ?? ''] ?? 'audio/mpeg' }));
    const el = createEl('audio');
    el.src = url;
    el.addEventListener('ended', () => this.stopAudio());
    this.audio = { id: topic.id, el, url };
    el.play().catch((e: unknown) => {
      this.stopAudio();
      new Notice(t('notice.audioFailed', { reason: e instanceof Error ? e.message : String(e) }));
    });
  }

  private stopAudio(): void {
    const a = this.audio;
    this.audio = undefined;
    if (!a) return;
    a.el.pause();
    URL.revokeObjectURL(a.url);
  }

  openHref(href: string | undefined): void {
    switch (hrefKind(href)) {
      case 'topic': {
        const id = href!.slice('xmind:#'.length);
        const sheet = this.wb?.sheets.find((s) => findTopic(s, id) !== undefined);
        if (!sheet) {
          new Notice(t('link.targetMissing'));
          break;
        }
        this.switchSheet(sheet.id);
        this.selection.select(id);
        break;
      }
      case 'vault': {
        const file = new URL(href!).searchParams.get('file');
        if (file) void this.app.workspace.openLinkText(file, this.openFile?.path ?? '', false);
        break;
      }
      case 'url':
        window.open(href, '_blank', 'noopener');
        break;
      default:
        break;
    }
  }

  private onContextMenu(hit: Hit, x: number, y: number): void {
    const c = this.controller;
    if (!c || !this.wb || this.brainstorm) return;
    const menu = new Menu();
    const run = (id: string) => (): void => {
      c.run(id);
    };
    switch (hit.kind) {
      case 'topic':
      case 'fold':
      case 'indicator': {
        if (!this.selection.has(hit.id)) c.pointerSelect(hit.id);
        const topic = findTopic(this.currentSheet(), hit.id);
        menu.addItem((i) => i.setTitle(t('menu.edit')).setIcon('pencil').onClick(run(CMD.edit)));
        menu.addItem((i) => i.setTitle(t('menu.addChild')).setIcon('corner-down-right').onClick(run(CMD.addChild)));
        menu.addItem((i) => i.setTitle(t('menu.addSibling')).setIcon('arrow-down').onClick(run(CMD.addSibling)));
        menu.addItem((i) => i.setTitle(t('menu.addParent')).setIcon('arrow-up').onClick(run(CMD.addParent)));
        menu.addSeparator();
        menu.addItem((i) => i.setTitle(t('menu.note')).setIcon('sticky-note').onClick(run(CMD.editNote)));
        menu.addItem((i) => i.setTitle(t('menu.task')).setIcon('clipboard-check').onClick(run(CMD.editTask)));
        menu.addItem((i) => i.setTitle(t('menu.link')).setIcon('link').onClick(run(CMD.editLink)));
        if (topic?.href) {
          menu.addItem((i) => i.setTitle(t('menu.openLink')).setIcon('external-link').onClick(() => this.openHref(topic.href)));
          menu.addItem((i) => i.setTitle(t('menu.removeLink')).setIcon('unlink').onClick(() => this.exec(() => setHref(this.sheetId, hit.id, undefined))));
        }
        menu.addItem((i) => i.setTitle(t('menu.markers')).setIcon('smile-plus').onClick(() => this.toolbar?.button('marker') && this.openMarkers(this.toolbar.button('marker')!)));
        menu.addItem((i) => i.setTitle(t('menu.structure')).setIcon('network').onClick(() => this.openStructureMenu(undefined, { x, y })));
        menu.addItem((i) => i.setTitle(t('menu.connect')).setIcon('spline').onClick(() => this.startRelationship()));
        menu.addItem((i) => i.setTitle(t('menu.fold')).setIcon('chevrons-down-up').onClick(run(CMD.toggleFold)));
        menu.addSeparator();
        menu.addItem((i) => i.setTitle(t('menu.copy')).setIcon('copy').onClick(() => this.menuCopy(false)));
        menu.addItem((i) => i.setTitle(t('menu.cut')).setIcon('scissors').onClick(() => this.menuCopy(true)));
        menu.addItem((i) => i.setTitle(t('menu.paste')).setIcon('clipboard-paste').onClick(() => void this.menuPaste()));
        menu.addSeparator();
        menu.addItem((i) => i.setTitle(t('menu.delete')).setIcon('trash').setWarning(true).onClick(run(CMD.delete)));
        break;
      }
      case 'relationship':
        menu.addItem((i) => i.setTitle(t('menu.renameRelationship')).setIcon('pencil').onClick(() => this.renameRelationship(hit.id)));
        menu.addItem((i) => i.setTitle(t('menu.deleteRelationship')).setIcon('trash').setWarning(true).onClick(() => this.deleteObject({ kind: 'relationship', id: hit.id })));
        break;
      case 'boundary':
        menu.addItem((i) => i.setTitle(t('menu.deleteBoundary')).setIcon('trash').setWarning(true).onClick(() => this.deleteObject({ kind: 'boundary', id: hit.id, ownerId: hit.ownerId })));
        break;
      case 'zone':
      case 'zone-fold':
      case 'zone-grip': {
        const folded = this.currentSheet().zones.find((z) => z.id === hit.id)?.extra.folded === true;
        menu.addItem((i) => i.setTitle(t(folded ? 'menu.unfoldZone' : 'menu.foldZone')).setIcon(folded ? 'chevrons-up-down' : 'chevrons-down-up').onClick(() => this.exec(() => setZoneFolded(this.sheetId, hit.id, !folded))));
        menu.addItem((i) => i.setTitle(t('menu.renameZone')).setIcon('pencil').onClick(() => this.renameZoneDialog(hit.id)));
        menu.addItem((i) => i.setTitle(t('menu.deleteZone')).setIcon('trash').setWarning(true).onClick(() => this.deleteObject({ kind: 'zone', id: hit.id })));
        break;
      }
      case 'summary':
        menu.addItem((i) => i.setTitle(t('menu.deleteSummary')).setIcon('trash').setWarning(true).onClick(() => this.deleteObject({ kind: 'summary', id: hit.id })));
        break;
      case 'background':
        menu.addItem((i) => i.setTitle(t('menu.addZone')).setIcon('frame').onClick(() => this.addZoneHere(this.canvasPoint(x, y))));
        menu.addItem((i) => i.setTitle(t('menu.paste')).setIcon('clipboard-paste').onClick(() => void this.menuPaste()));
        menu.addItem((i) => i.setTitle(t('toolbar.fit')).setIcon('maximize').onClick(() => this.fit()));
        menu.addSeparator();
        menu.addItem((i) => i.setTitle(t('menu.exportPng')).setIcon('image').onClick(() => void this.exportAs('png')));
        menu.addItem((i) => i.setTitle(t('menu.exportSvg')).setIcon('file-code').onClick(() => void this.exportAs('svg')));
        menu.addItem((i) => i.setTitle(t('menu.exportMarkdown')).setIcon('file-text').onClick(() => void this.exportAs('markdown')));
        break;
    }
    menu.showAtPosition({ x, y });
  }

  private menuCopy(cut: boolean): void {
    const c = this.controller;
    if (!c) return;
    const payload = cut ? c.handleCut() : c.handleCopy();
    if (!payload) return;
    this.internalClip = payload;
    navigator.clipboard?.writeText(payload.text).catch((e: unknown) => console.warn('[map-weaver] system clipboard not writable; internal clipboard still works', e));
  }

  private async menuPaste(): Promise<void> {
    const c = this.controller;
    if (!c) return;
    let text = '';
    try {
      text = (await navigator.clipboard?.readText()) ?? '';
    } catch (e) {
      console.warn('[map-weaver] system clipboard not readable; using internal clipboard', e);
    }
    const clip = this.internalClip;
    const json = clip && (!text || clip.text === text) ? clip.json : undefined;
    c.handlePaste({ ...(json ? { json } : {}), ...(text || clip?.text ? { text: text || clip?.text } : {}) });
  }

  private renameRelationship(id: string): void {
    const rel = this.currentSheet().relationships.find((r) => r.id === id);
    if (!rel) return;
    new PromptModal(this.app, t('editor.relationshipTitle'), rel.title ?? '', (v) => this.exec(() => updateRelationship(this.sheetId, id, { title: v.trim() || undefined }))).open();
  }

  /** Double click on an equation: edit the LaTeX, draw the picture again with Obsidian's MathJax. */
  private editFormula(topic: Topic): void {
    const sheetId = this.sheetId;
    new PromptModal(this.app, t('formula.heading'), formulaOf(topic) ?? '', (v) => {
      const latex = v.trim();
      if (!latex) return;
      void this.drawFormula(latex).then((image) => {
        if (!this.wb) return;
        this.wb.attachments.set(image.name, image.bytes);
        this.exec(() => setFormula(sheetId, topic.id, latex, { src: `xap:${image.name}`, width: image.width, height: image.height, extra: {} }));
      }).catch((e: unknown) => new Notice(t('formula.failed', { reason: e instanceof Error ? e.message : String(e) })));
    }).open();
  }

  private async drawFormula(latex: string): Promise<{ name: string; bytes: Uint8Array; width: number; height: number }> {
    await loadMathJax();
    const host = activeDocument.body.createDiv({ cls: 'mw-formula-probe' });
    try {
      host.appendChild(renderMath(latex, true));
      void finishRenderMath();
      const svg = host.querySelector('svg');
      if (!svg) throw new Error('no picture');
      const box = svg.getBoundingClientRect();
      const width = Math.max(1, Math.round(box.width));
      const height = Math.max(1, Math.round(box.height));
      svg.setAttribute('width', String(width));
      svg.setAttribute('height', String(height));
      svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      // MathJax may draw glyphs as <use> of shared paths elsewhere in the page: copy them in, or the file shows nothing
      for (const use of Array.from(svg.querySelectorAll('use'))) {
        const ref = (use.getAttribute('href') ?? use.getAttribute('xlink:href') ?? '').replace(/^#/, '');
        const target = ref ? activeDocument.getElementById(ref) : null;
        if (!target || svg.contains(target)) continue;
        const copy = target.cloneNode(true) as Element;
        copy.removeAttribute('id');
        const g = activeDocument.createElementNS('http://www.w3.org/2000/svg', 'g');
        const tf = use.getAttribute('transform');
        if (tf) g.setAttribute('transform', tf);
        const x = use.getAttribute('x');
        const y = use.getAttribute('y');
        if (x || y) g.setAttribute('transform', `${g.getAttribute('transform') ?? ''} translate(${x ?? 0} ${y ?? 0})`.trim());
        g.appendChild(copy);
        use.replaceWith(g);
      }
      const title = activeDocument.createElementNS('http://www.w3.org/2000/svg', 'title');
      title.textContent = latex;
      svg.prepend(title);
      const text = new XMLSerializer().serializeToString(svg).replace(/currentColor/g, '#000000');
      return { name: `resources/formula-${newId()}.svg`, bytes: new TextEncoder().encode(text), width, height };
    } finally {
      host.remove();
    }
  }

  private renameZoneDialog(id: string): void {
    const z = this.currentSheet().zones.find((x) => x.id === id);
    if (!z) return;
    new PromptModal(this.app, t('zone.heading'), typeof z.extra.title === 'string' ? z.extra.title : '', (v) => this.exec(() => renameZone(this.sheetId, id, v.trim()))).open();
  }

  /**
   * A zone round the selected floating topics (and the zones among them); without such a selection an empty zone of
   * 320 x 200 at the pointer (or the middle of the view). Zones that lie inside the new one go into it.
   */
  private addZoneHere(at?: { x: number; y: number }): void {
    const layout = this.layout;
    if (!layout || !this.wb || !this.canvas) return;
    const sheet = this.currentSheet();
    const floating = new Set(sheet.rootTopic.children.detached.map((x) => x.id));
    const picked = this.selection.ids.filter((id) => floating.has(id));
    const PAD = 40;
    const subtree = (id: string): string[] => {
      const topic = findTopic(sheet, id);
      return topic ? [id, ...[...topic.children.attached, ...topic.children.callout].flatMap((c) => subtree(c.id))] : [];
    };
    let frame: { x: number; y: number; width: number; height: number };
    if (picked.length) {
      const rects = picked.flatMap((id) => subtree(id)).flatMap((id) => layout.topics.get(id)?.rect ?? []);
      // a picked topic that is hidden (inside a folded zone) has no box
      if (!rects.length) return;
      const x1 = Math.min(...rects.map((r) => r.x));
      const y1 = Math.min(...rects.map((r) => r.y));
      const x2 = Math.max(...rects.map((r) => r.x + r.width));
      const y2 = Math.max(...rects.map((r) => r.y + r.height));
      frame = { x: x1 - PAD, y: y1 - PAD, width: x2 - x1 + 2 * PAD, height: y2 - y1 + 2 * PAD };
    } else {
      const c = this.viewport.toSheet(at?.x ?? this.canvas.clientWidth / 2, at?.y ?? this.canvas.clientHeight / 2);
      frame = { x: c.x - 160, y: c.y - 100, width: 320, height: 200 };
    }
    // zones that lie inside the new one belong to it by where they lie; only topics go into `items`
    const items = picked;
    new PromptModal(this.app, t('zone.heading'), t('zone.default'), (v) => this.exec(() => compositeCommand('Add zone', [addZone(this.sheetId, { title: v.trim(), frame, items }), adoptInZones(this.sheetId, items)]))).open();
  }

  private deleteObject(o: ObjectSelection): void {
    this.objectSel = undefined;
    if (o.kind === 'zone') this.exec(() => removeZone(this.sheetId, o.id));
    else if (o.kind === 'relationship') this.exec(() => removeRelationship(this.sheetId, o.id));
    else if (o.kind === 'boundary' && o.ownerId) this.exec(() => removeBoundary(this.sheetId, o.ownerId!, o.id));
    else if (o.kind === 'summary') {
      const owner = this.layout?.summaries.find((s) => s.id === o.id)?.ownerId;
      if (owner) this.exec(() => removeSummary(this.sheetId, owner, o.id));
    }
  }

  // ---------------------------------------------------------------- dragging topics

  private canDrag(hit: Hit, pointerType: string): boolean {
    if (hit.kind === 'legend') return !!this.wb && !this.brainstorm && !!this.layout?.legend;
    if (hit.kind === 'zone' || hit.kind === 'zone-grip') return !!this.wb && !this.brainstorm && !this.relationFrom && (pointerType === 'mouse' || this.objectSel?.id === hit.id);
    if (hit.kind !== 'topic' || this.brainstorm || this.relationFrom || !this.wb) return false;
    if (hit.id === this.currentSheet().rootTopic.id) return false;
    // On touch screens a drag pans unless the topic is already selected.
    return pointerType === 'mouse' || this.selection.has(hit.id);
  }

  private dragStart(hit: Hit): void {
    if (hit.kind === 'legend' && this.svg && this.layout?.legend) {
      const legend = this.svg.querySelector('.mw-legend');
      if (!legend) return;
      const ghost = activeDocument.createElementNS(SVG_NS, 'g');
      ghost.classList.add('mw-drag-ghost', 'mw-no-pointer');
      ghost.setAttribute('opacity', '0.6');
      ghost.appendChild(legend.cloneNode(true));
      this.svg.appendChild(ghost);
      legend.classList.add('mw-drag-source');
      this.drag = { ids: [], ghost, originals: [legend], drop: undefined, targetEl: undefined, dx: 0, dy: 0, legend: { x: this.layout.legend.x, y: this.layout.legend.y } };
      return;
    }
    if (hit.kind === 'zone-grip' && this.svg) {
      // the grip at the bottom right corner changes the size; the frame follows the pointer while it moves
      const z = this.currentSheet().zones.find((x) => x.id === hit.id);
      // the frame as drawn: a zone that fits its content is not the size the file says
      const r = this.layout?.zones?.find((x) => x.id === hit.id)?.rect ?? (z ? zoneRect(z) : undefined);
      if (!z || !r) return;
      const ghost = activeDocument.createElementNS(SVG_NS, 'g');
      ghost.classList.add('mw-drag-ghost', 'mw-no-pointer');
      this.svg.appendChild(ghost);
      this.selection.clear();
      this.objectSel = { kind: 'zone', id: hit.id };
      this.drag = { ids: [], ghost, originals: [], drop: undefined, targetEl: undefined, dx: 0, dy: 0, resize: { id: hit.id, width: r.width, height: r.height, lockRatio: z.extra.lockRatio === true } };
      return;
    }
    if (hit.kind === 'zone' && this.svg) {
      // the zone drags the floating topics and zones inside it along
      const drawn = new Map((this.layout?.zones ?? []).map((z) => [z.id, z.rect]));
      const members = zoneMembers(this.currentSheet(), hit.id, drawn);
      const zoneEls = [hit.id, ...members.zones].map((id) => this.svg!.querySelector(`.mw-zone[data-zone-id="${CSS.escape(id)}"]`));
      const topicEls = members.topics.map((id) => this.svg!.querySelector(`.mw-topic[data-topic-id="${CSS.escape(id)}"]`));
      const originals = [...zoneEls, ...topicEls].filter((e): e is Element => !!e);
      const ghost = activeDocument.createElementNS(SVG_NS, 'g');
      ghost.classList.add('mw-drag-ghost', 'mw-no-pointer');
      ghost.setAttribute('opacity', '0.6');
      for (const e of originals) ghost.appendChild(e.cloneNode(true));
      this.svg.appendChild(ghost);
      for (const e of originals) e.classList.add('mw-drag-source');
      this.selection.clear();
      this.objectSel = { kind: 'zone', id: hit.id };
      this.drag = { ids: [], ghost, originals, drop: undefined, targetEl: undefined, dx: 0, dy: 0, zone: hit.id };
      return;
    }
    if (hit.kind !== 'topic' || !this.svg || !this.controller) return;
    if (!this.selection.has(hit.id)) this.controller.pointerSelect(hit.id);
    const rootId = this.currentSheet().rootTopic.id;
    const ids = this.selection.ids.filter((id) => id !== rootId);
    const ghost = activeDocument.createElementNS(SVG_NS, 'g');
    ghost.classList.add('mw-drag-ghost');
    ghost.classList.add('mw-no-pointer');
    ghost.setAttribute('opacity', '0.6');
    const originals: Element[] = [];
    for (const id of ids) {
      const g = this.svg.querySelector(`.mw-topic[data-topic-id="${CSS.escape(id)}"]`);
      if (!g) continue;
      originals.push(g);
      ghost.appendChild(g.cloneNode(true));
    }
    this.svg.appendChild(ghost);
    for (const g of originals) g.classList.add('mw-drag-source');
    this.drag = { ids, ghost, originals, drop: undefined, targetEl: undefined, dx: 0, dy: 0 };
  }

  private dragMove(dx: number, dy: number, cx: number, cy: number): void {
    const d = this.drag;
    if (!d || !this.layout) return;
    d.dx = dx;
    d.dy = dy;
    d.ghost.setAttribute('transform', `translate(${dx / this.viewport.scale} ${dy / this.viewport.scale})`);
    if (d.resize) {
      const { w, h } = this.resizedTo(d.resize, dx, dy);
      const g = this.svg?.querySelector(`.mw-zone[data-zone-id="${CSS.escape(d.resize.id)}"]`);
      g?.querySelector('.mw-zone-frame')?.setAttribute('width', String(w));
      g?.querySelector('.mw-zone-frame')?.setAttribute('height', String(h));
      return;
    }
    if (d.legend || d.zone) return;
    d.targetEl?.classList.remove('mw-drop-target');
    d.targetEl = undefined;
    d.drop = undefined;
    const under = activeDocument.elementFromPoint(cx, cy);
    const targetG = under?.closest?.('.mw-topic[data-topic-id]');
    const targetId = targetG?.getAttribute('data-topic-id');
    if (!targetG || !targetId || d.ids.includes(targetId) || this.isInsideDragged(targetId, d.ids)) return;
    const placed = this.layout.topics.get(targetId);
    if (!placed) return;
    const p = this.canvasPoint(cx, cy);
    const s = this.viewport.toSheet(p.x, p.y);
    const horizontal = placed.side === 'left' || placed.side === 'right';
    const frac = horizontal ? (s.y - placed.rect.y) / placed.rect.height : (s.x - placed.rect.x) / placed.rect.width;
    const isRoot = targetId === this.currentSheet().rootTopic.id || placed.role === 'central';
    const position = isRoot || (frac >= 0.25 && frac <= 0.75) ? 'child' : frac < 0.25 ? 'before' : 'after';
    d.drop = { targetId, position };
    d.targetEl = targetG;
    targetG.classList.add('mw-drop-target');
  }

  private isInsideDragged(topicId: string, dragged: string[]): boolean {
    const sheet = this.currentSheet();
    let cur = this.layout?.topics.get(topicId)?.parentId;
    while (cur) {
      if (dragged.includes(cur)) return true;
      cur = this.layout?.topics.get(cur)?.parentId;
    }
    void sheet;
    return false;
  }

  private dragEnd(cx: number, cy: number, mods: PointerMods): void {
    const d = this.drag;
    if (!d) return;
    const drop = d.drop;
    this.cleanupDrag();
    if (d.resize) {
      const { w, h } = this.resizedTo(d.resize, d.dx, d.dy);
      const id = d.resize.id;
      const at = this.layout?.zones?.find((z) => z.id === id)?.rect;
      if (w !== d.resize.width || h !== d.resize.height) this.exec(() => resizeZone(this.sheetId, id, w, h, at));
      else this.requestRender();
      return;
    }
    if (d.zone) {
      const k = this.viewport.scale;
      const zone = d.zone;
      if (Math.abs(d.dx) + Math.abs(d.dy) > 0) this.controller?.moveZoneBy(zone, d.dx / k, d.dy / k);
      return;
    }
    if (d.legend) {
      // stored relative to the center of the central topic, like XMind
      const root = this.layout?.topics.get(this.currentSheet().rootTopic.id);
      const k = this.viewport.scale;
      if (root) this.exec(() => setLegendPosition(this.sheetId, { x: d.legend!.x + d.dx / k - (root.rect.x + root.rect.width / 2), y: d.legend!.y + d.dy / k - (root.rect.y + root.rect.height / 2) }));
      return;
    }
    const c = this.controller;
    if (!c || d.ids.length === 0) return;
    if (drop) {
      c.dropTopics(d.ids, drop);
      return;
    }
    const first = d.ids[0]!;
    const placed = this.layout?.topics.get(first);
    const p = this.canvasPoint(cx, cy);
    const pos = this.viewport.toSheet(p.x, p.y);
    if (placed?.role === 'floating' && d.ids.length === 1) {
      // keep the grab offset: move by the pointer delta
      const k = this.viewport.scale;
      c.moveFloating(first, { x: placed.rect.x + placed.rect.width / 2 + d.dx / k, y: placed.rect.y + placed.rect.height / 2 + d.dy / k });
    } else if (mods.alt) c.dropTopics(d.ids, { floating: pos });
  }

  /** Size of a zone being resized after the pointer moved by `dx`, `dy` screen px; a zone with a fixed ratio keeps it. */
  private resizedTo(r: NonNullable<DragState['resize']>, dx: number, dy: number): { w: number; h: number } {
    const k = this.viewport.scale;
    let w = Math.max(60, Math.round(r.width + dx / k));
    let h = Math.max(60, Math.round(r.height + dy / k));
    if (r.lockRatio) {
      const ratio = r.height / r.width;
      if (Math.abs(dx) >= Math.abs(dy)) h = Math.max(60, Math.round(w * ratio));
      else w = Math.max(60, Math.round(h / ratio));
    }
    return { w, h };
  }

  private dragCancel(): void {
    const was = this.drag?.resize;
    if (this.drag) this.cleanupDrag();
    // the frame was stretched while dragging: draw it as the model has it
    if (was) this.requestRender();
  }

  private cleanupDrag(): void {
    const d = this.drag;
    this.drag = undefined;
    if (!d) return;
    d.ghost.remove();
    for (const g of d.originals) g.classList.remove('mw-drag-source');
    d.targetEl?.classList.remove('mw-drop-target');
  }

  // ---------------------------------------------------------------- inline editing, note, link

  private startInlineEdit(topicId: string, opts: { initialText?: string; selectAll?: boolean; isNew?: boolean }): void {
    const canvas = this.canvas;
    const wb = this.wb;
    if (!this.layout?.topics.get(topicId) || !canvas || !wb || this.brainstorm) return;
    this.editor?.close();
    // While typing, the topic is laid out with the new text so that it grows. The model keeps its title until the edit
    // ends (undo stack and autosave only see the final text), so the title is put back before the edit is finished.
    const topic = findTopic(this.currentSheet(), topicId);
    const originalTitle = topic?.title ?? '';
    let previewed = false;
    let shown = originalTitle;
    const restoreTitle = (): void => {
      if (!previewed || !topic) return;
      previewed = false;
      topic.title = originalTitle;
      this.modelVersion += 1;
    };
    // serializing (save, conflict copy) reads the model: it must see the title of the topic, not the text being typed
    this.editPreview = {
      revert: () => {
        if (previewed && topic) topic.title = originalTitle;
      },
      apply: () => {
        if (previewed && topic) topic.title = shown;
      },
    };
    this.editingId = topicId;
    // An empty title has no text to sit on (a new topic): a zero-width space gives it a line with the topic's own look.
    const EMPTY = '\u200b';
    if (topic && topic.title.trim() === '') {
      previewed = true;
      shown = EMPTY;
      topic.title = EMPTY;
      this.relayout();
    }
    const placed = this.layout?.topics.get(topicId);
    if (!placed) {
      restoreTitle();
      return;
    }
    const { width, height } = this.canvasSize();
    this.viewport.reveal(placed.rect, width, height, 60);
    this.applyViewport();
    const p = this.viewport.toScreen(placed.rect.x, placed.rect.y);
    const scale = this.viewport.scale;
    const topicEl = this.svg?.querySelector(`.mw-topic[data-topic-id="${CSS.escape(topicId)}"]`);
    const textEls = Array.from(topicEl?.querySelectorAll('.mw-text') ?? []);
    const textEl = textEls[0];
    const fontPx = textEl ? parseFloat(getComputedStyle(textEl.querySelector('tspan') ?? textEl).fontSize || '14') * scale : 14 * scale;
    const measure = (): { box: { left: number; top: number; width: number; height: number }; look?: InlineEditorOptions['look'] } => {
      const tEl = this.svg?.querySelector(`.mw-topic[data-topic-id="${CSS.escape(topicId)}"]`);
      const tEls = Array.from(tEl?.querySelectorAll('.mw-text') ?? []);
      const first = tEls[0];
      const cr = canvas.getBoundingClientRect();
      if (!first) return { box: { left: p.x, top: p.y, width: placed.rect.width * scale, height: placed.rect.height * scale } };
      const rects = tEls.map((e) => e.getBoundingClientRect());
      const l = Math.min(...rects.map((r) => r.left));
      const tp = Math.min(...rects.map((r) => r.top));
      const r = Math.max(...rects.map((x) => x.right));
      const bt = Math.max(...rects.map((x) => x.bottom));
      const box = { left: l - cr.left, top: tp - cr.top, width: r - l, height: bt - tp };
      const cs = getComputedStyle(first.querySelector('tspan') ?? first);
      const anchor = first.getAttribute('text-anchor');
      return {
        box,
        look: {
          fontFamily: cs.fontFamily,
          fontWeight: cs.fontWeight,
          fontStyle: cs.fontStyle,
          color: cs.fill && cs.fill !== 'none' ? cs.fill : cs.color,
          align: anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left',
          lineHeightPx: Math.max(1, box.height / tEls.length),
          decoration: cs.textDecorationLine && cs.textDecorationLine !== 'none' ? cs.textDecorationLine : 'none',
        },
      };
    };
    const { box, look } = measure();
    topicEl?.classList.add('mw-editing');
    const editingEl = (): Element | null | undefined => this.svg?.querySelector(`.mw-topic[data-topic-id="${CSS.escape(topicId)}"]`);
    const stopEditing = (): void => {
      this.editingId = undefined;
      if (this.previewFrame !== undefined) window.cancelAnimationFrame(this.previewFrame);
      this.previewFrame = undefined;
      editingEl()?.classList.remove('mw-editing');
    };
    const handle: InlineEditorHandle = openInlineEditor({
      host: canvas,
      box,
      text: originalTitle,
      ...(look ? { look } : {}),
      ...(opts.initialText !== undefined ? { initialText: opts.initialText } : {}),
      ...(opts.selectAll !== undefined ? { selectAll: opts.selectAll } : {}),
      fontSizePx: Number.isFinite(fontPx) ? fontPx : 14 * scale,
      ...(look && topic
        ? {
            onInput: (text: string) => {
              if (this.editor !== handle || this.brainstorm) return;
              previewed = true;
              shown = text === '' ? EMPTY : text;
              topic.title = shown;
              // one layout per frame, however fast the typing is
              if (this.previewFrame !== undefined) return;
              this.previewFrame = window.requestAnimationFrame(() => {
                this.previewFrame = undefined;
                if (this.editor !== handle) return;
                this.previewing = true;
                try {
                  this.relayout();
                } finally {
                  this.previewing = false;
                }
                const m = measure();
                handle.place(m.box, m.look?.lineHeightPx);
              });
            },
          }
        : {}),
      onCommit: (text, followUp) => {
        stopEditing();
        restoreTitle();
        if (this.editor === handle) this.editPreview = undefined;
        if (this.editor !== handle) return;
        this.editor = undefined;
        this.controller?.finishEdit(topicId, text, opts.isNew ? { isNew: true } : {});
        this.canvasFocusSoon();
        if (followUp === 'child') this.controller?.run(CMD.addChild);
      },
      onCancel: () => {
        stopEditing();
        restoreTitle();
        if (this.editor === handle) this.editPreview = undefined;
        if (this.editor !== handle) return;
        this.editor = undefined;
        this.controller?.finishEdit(topicId, null, opts.isNew ? { isNew: true } : {});
        this.canvasFocusSoon();
      },
    });
    this.editor = handle;
  }

  /** XMind 27's task window for a topic; `done` runs when it is closed (the Gantt chart redraws then). */
  private openTaskEditor(topicId: string, done?: () => void): void {
    if (!this.wb || !findTopic(this.currentSheet(), topicId)) return;
    const sid = this.sheetId;
    new TaskModal(
      this.app,
      this.currentSheet(),
      topicId,
      (r) => {
        if (r.kind === 'remove') this.exec(() => removePlan(sid, topicId));
        else this.exec(() => setPlans(sid, r.entries));
      },
      { ...(done ? { onClosed: done } : {}) },
    ).open();
  }

  /** `pred` finishes before `succ` starts (drag in the Gantt chart). */
  private linkTasks(pred: string, succ: string): void {
    const sheet = this.currentSheet();
    const target = findTopic(sheet, succ);
    if (!target) return;
    if (predecessorsOf(target).some((d) => d.id === pred)) return void new Notice(t('task.linkExists'));
    if (wouldCycle(sheet, pred, succ)) return void new Notice(t('task.cycle'));
    this.exec(() => setPlans(this.sheetId, [{ id: succ, patch: { predecessors: [...predecessorsOf(target), { type: 'FS', id: pred }] } }]));
  }

  private openNoteEditor(topicId: string): void {
    const topic = this.wb ? findTopic(this.currentSheet(), topicId) : undefined;
    if (!topic) return;
    const initial = topic.notes ? { ...(topic.notes.plain !== undefined ? { plain: topic.notes.plain } : {}), ...(topic.notes.html !== undefined ? { html: topic.notes.html } : {}) } : undefined;
    new NoteModal(this.app, initial, (note) => this.exec(() => setNote(this.sheetId, topicId, note))).open();
  }

  private openLinkPicker(topicId: string): void {
    const topic = this.wb ? findTopic(this.currentSheet(), topicId) : undefined;
    if (!topic || !this.wb) return;
    new LinkPicker(this.app, this.currentSheet(), topic.href, (href) => {
      this.exec(() => setHref(this.sheetId, topicId, href));
      if (href) new Notice(t('notice.linkSet'));
    }).open();
  }

  private canvasFocusSoon(): void {
    // a follow-up edit (Tab adds a child and edits it) must keep the focus it already has
    window.setTimeout(() => {
      if (!this.editor?.isOpen) this.canvas?.focus({ preventScroll: true });
    }, 0);
  }

  // ---------------------------------------------------------------- saving

  private scheduleAutosave(): void {
    this.clearAutosave();
    if (!this.ctx.settings.autosave) return;
    this.autosaveTimer = window.setTimeout(() => {
      this.autosaveTimer = undefined;
      void this.saveNow();
    }, this.ctx.settings.autosaveDelayMs);
  }

  private clearAutosave(): void {
    if (this.autosaveTimer !== undefined) window.clearTimeout(this.autosaveTimer);
    this.autosaveTimer = undefined;
  }

  /** Writes the workbook now. `force` also writes an unchanged workbook (manual save). Returns true when nothing unsaved remains. */
  async saveNow(force = false): Promise<boolean> {
    this.clearAutosave();
    if (this.inflight) await this.inflight;
    const file = this.openFile;
    if (!this.wb || !file) return true;
    if (this.save.state === 'conflict') {
      this.promptConflict(file);
      return false;
    }
    if (!this.save.beginSave(force)) return !this.save.hasUnsavedChanges;
    this.updateStatus();
    this.inflight = this.write(file, this.wb);
    let ok: boolean;
    try {
      ok = await this.inflight;
    } finally {
      this.inflight = undefined;
    }
    if (ok) {
      if (this.save.saveSucceeded()) this.scheduleAutosave();
      if (force) new Notice(t('notice.saved', { name: file.basename }));
    } else this.save.saveFailed();
    this.updateStatus();
    return ok && !this.save.hasUnsavedChanges;
  }

  /** The bytes of the workbook as it is saved: without the text that is being typed (it is not part of the map yet). */
  private serialize(wb: Workbook): Uint8Array {
    this.editPreview?.revert();
    try {
      return writeWorkbook(wb);
    } finally {
      this.editPreview?.apply();
    }
  }

  private async write(file: TFile, wb: Workbook): Promise<boolean> {
    let bytes: Uint8Array;
    try {
      bytes = this.serialize(wb);
    } catch (e) {
      console.error('[map-weaver] serializing failed', e);
      new Notice(t('notice.saveFailed', { name: file.basename, reason: errorMessage(e) }), 10_000);
      return false;
    }
    this.writing = true;
    try {
      await this.app.vault.modifyBinary(file, toArrayBuffer(bytes));
      this.lastWritten = bytes;
      return true;
    } catch (e) {
      console.error('[map-weaver] writing failed', file.path, e);
      new Notice(t('notice.saveFailed', { name: file.basename, reason: errorMessage(e) }), 10_000);
      return false;
    } finally {
      this.writing = false;
    }
  }

  /** Save before the view closes or switches file. A failure is shown and logged; nothing is dropped silently. */
  async flush(): Promise<void> {
    if (!this.wb || !this.openFile) return;
    if (this.save.state === 'conflict') {
      // The user never answered the dialog: keep their edits as a copy instead of losing them.
      await this.saveCopy(this.openFile);
      return;
    }
    if (this.save.hasUnsavedChanges) await this.saveNow();
  }

  private onVaultModify(file: TFile): void {
    if (!this.openFile || file.path !== this.openFile.path || !this.wb) return;
    this.externalQueue = this.externalQueue.then(() => this.handleExternal(file)).catch((e: unknown) => console.error('[map-weaver] external change handling failed', e));
  }

  private async handleExternal(file: TFile): Promise<void> {
    if (this.writing || this.inflight) return; // our own write in progress
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await this.app.vault.readBinary(file));
    } catch (e) {
      console.error('[map-weaver] could not read changed file', e);
      return;
    }
    const own = !!this.lastWritten && bytesEqual(bytes, this.lastWritten);
    this.save.setWarnOnExternalChange(this.ctx.settings.warnOnExternalChange);
    const action = this.save.externalChange(own);
    this.updateStatus();
    if (action === 'reload') {
      const ok = await this.loadFromDisk(file, true);
      if (ok) new Notice(t('notice.reloaded', { name: file.basename }));
      else new Notice(t('notice.reloadFailed', { name: file.basename, reason: 'see the editor' }));
    } else if (action === 'prompt') this.promptConflict(file);
    else if (action === 'keep-local') console.warn('[map-weaver] file changed on disk; keeping local edits (warning is off)', file.path);
  }

  private promptConflict(file: TFile): void {
    new ConflictModal(this.app, file.basename, (choice) => void this.resolveConflict(file, choice)).open();
  }

  private async resolveConflict(file: TFile, choice: ConflictChoice | null): Promise<void> {
    if (choice === null) {
      this.updateStatus();
      return; // still in conflict: the next save asks again
    }
    const resolution = this.save.resolveConflict(choice);
    if (resolution === 'save-now') await this.saveNow(true);
    else if (resolution === 'reload') await this.loadFromDisk(file, true);
    else {
      await this.saveCopy(file);
      await this.loadFromDisk(file, true);
    }
    this.updateStatus();
  }

  /** Writes the in-memory workbook next to the file as "<name> (conflict copy).xmind". */
  private async saveCopy(file: TFile): Promise<void> {
    if (!this.wb) return;
    try {
      const folder = file.parent?.path ?? '';
      const path = normalizePath(uniqueCopyPath((p) => this.app.vault.getAbstractFileByPath(p) !== null, folder, `${file.basename} (conflict copy)`));
      await this.app.vault.createBinary(path, toArrayBuffer(this.serialize(this.wb)));
      new Notice(t('conflict.copySaved', { path }), 10_000);
    } catch (e) {
      console.error('[map-weaver] saving a copy failed', e);
      new Notice(t('notice.saveFailed', { name: file.basename, reason: errorMessage(e) }), 10_000);
    }
  }

  // ---------------------------------------------------------------- misc accessors for tests / embeds

  get currentFile(): TFile | null {
    return this.openFile;
  }
}

interface DragState {
  ids: string[];
  ghost: SVGGElement;
  originals: Element[];
  drop: { targetId: string; position: 'child' | 'before' | 'after' } | undefined;
  targetEl: Element | undefined;
  /** Pointer movement since the drag started, screen px. */
  dx: number;
  dy: number;
  /** Set when the marker legend is dragged: where its top-left corner was, in sheet coordinates. */
  legend?: { x: number; y: number };
  /** Set when a zone is dragged: its id. */
  zone?: string;
  /** Set when a zone is resized at its grip: the size it had, and whether the ratio is fixed. */
  resize?: { id: string; width: number; height: number; lockRatio: boolean };
}

function uniqueCopyPath(exists: (p: string) => boolean, folder: string, base: string): string {
  const dir = folder && folder !== '/' ? `${folder}/` : '';
  let p = `${dir}${base}.${EXTENSION}`;
  for (let i = 2; exists(p); i++) p = `${dir}${base} ${i}.${EXTENSION}`;
  return p;
}

export type { Box };
export { hitFromTarget };
