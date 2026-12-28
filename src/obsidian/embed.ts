import { Component, Notice, TFile, setIcon } from 'obsidian';
import type { App, MarkdownPostProcessorContext } from 'obsidian';
import { t } from '../i18n';
import { DEFAULT_LAYOUT_OPTIONS, createSheetRenderer, layoutSheetWithWarnings, readWorkbook } from './deps';
import type { Sheet, SheetRendererEx, Workbook } from './deps';
import { loadWebFonts, missingWebFonts, usedFamilies } from './fonts';
import { EXTENSION, PLUGIN_ID, errorMessage, isDarkTheme } from './host';
import type { MapWeaverContext } from './host';

export interface EmbedSize {
  width?: number;
  height: number;
}

/**
 * Size from the embed syntax. `![[map.xmind|400]]` = height 400, `|600x300` = width 600, height 300.
 * Obsidian may expose the number as `alt` or as a `width` attribute; both mean the height for maps.
 */
export function parseEmbedSize(attrs: { alt?: string | null; width?: string | null; height?: string | null }, defaultHeight: number): EmbedSize {
  const num = (v: string | null | undefined): number | undefined => {
    const n = v ? Number.parseInt(v, 10) : NaN;
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const m = /(?:^|\|)\s*(\d+)(?:x(\d+))?\s*$/.exec(attrs.alt ?? '');
  if (m) {
    const a = Number(m[1]);
    return m[2] ? { width: a, height: Number(m[2]) } : { height: a };
  }
  const h = num(attrs.height);
  if (h) {
    const w = num(attrs.width);
    return w ? { width: w, height: h } : { height: h };
  }
  return { height: num(attrs.width) ?? defaultHeight };
}

/** "Sheet title" from a link subpath ("#Sheet%20title" or "#Sheet title"). Block/heading syntax is not used. */
export function sheetFromSubpath(subpath: string | undefined): string | undefined {
  if (!subpath) return undefined;
  const raw = subpath.replace(/^#/, '');
  if (!raw) return undefined;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw; // not valid percent-encoding: the title contains a literal "%"
  }
}

export function pickSheet(wb: Workbook, name: string | undefined): { sheet: Sheet; missing: boolean } {
  const fallback = wb.sheets.find((s) => s.id === wb.activeSheetId) ?? wb.sheets[0];
  if (!fallback) throw new Error('The file contains no sheets.');
  if (!name) return { sheet: fallback, missing: false };
  const lower = name.toLowerCase();
  const hit = wb.sheets.find((s) => s.title === name) ?? wb.sheets.find((s) => s.title.toLowerCase() === lower) ?? wb.sheets.find((s) => s.id === name);
  return hit ? { sheet: hit, missing: false } : { sheet: wb.sheets[0] ?? fallback, missing: true };
}

const cache = new Map<string, { key: string; wb: Workbook }>();
const CACHE_MAX = 16;

async function loadWorkbook(app: App, file: TFile): Promise<Workbook> {
  const key = `${file.stat.mtime}:${file.stat.size}`;
  const hit = cache.get(file.path);
  if (hit && hit.key === key) return hit.wb;
  const wb = readWorkbook(new Uint8Array(await app.vault.readBinary(file)));
  cache.delete(file.path);
  cache.set(file.path, { key, wb });
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
  return wb;
}

export interface EmbedHost {
  containerEl: HTMLElement;
}

/**
 * Read-only embed of a map: fitted to the box, click or the open button opens the editor at the shown sheet.
 * Re-renders when the file is modified.
 */
export class XmindEmbed extends Component {
  private renderer: SheetRendererEx | undefined;
  private timer: number | undefined;
  private shownSheetId: string | undefined;
  private canvas: HTMLElement | undefined;

  constructor(
    private readonly ctx: MapWeaverContext,
    private readonly host: EmbedHost,
    private file: TFile,
    private readonly subpath: string | undefined,
    private readonly sourcePath: string | undefined,
  ) {
    super();
  }

  override onload(): void {
    this.registerDomEvent(this.host.containerEl, 'click', (e) => void this.openInEditor(e));
    this.registerEvent(
      this.ctx.app.vault.on('modify', (f) => {
        if (f.path !== this.file.path) return;
        if (this.timer !== undefined) window.clearTimeout(this.timer);
        this.timer = window.setTimeout(() => void this.loadFile(), 200);
      }),
    );
    this.registerEvent(
      this.ctx.app.vault.on('rename', (f, oldPath) => {
        if (oldPath === this.file.path && f instanceof TFile) this.file = f;
      }),
    );
    this.register(() => {
      if (this.timer !== undefined) window.clearTimeout(this.timer);
    });
  }

  override onunload(): void {
    this.renderer?.dispose();
    this.renderer = undefined;
  }

  /** Called by Obsidian's embed machinery after creation, and by us on file changes. */
  async loadFile(): Promise<void> {
    const el = this.host.containerEl;
    el.addClass('mw-embed');
    el.setAttribute('data-plugin-id', PLUGIN_ID);
    const size = parseEmbedSize(
      { alt: el.getAttribute('alt'), width: el.getAttribute('width'), height: el.getAttribute('height') },
      this.ctx.settings.embedHeight,
    );
    el.empty();
    el.style.height = `${size.height}px`;
    el.addClass('mw-embed-sized');
    if (size.width) el.style.width = `${size.width}px`;
    const status = el.createDiv({ cls: 'mw-status', text: t('embed.loading') });
    try {
      const wb = await loadWorkbook(this.ctx.app, this.file);
      const { sheet, missing } = pickSheet(wb, sheetFromSubpath(this.subpath));
      this.shownSheetId = sheet.id;
      status.remove();
      this.draw(el, wb, sheet);
      if (missing) this.ctx.noticeOnce(`embed-sheet:${this.sourcePath ?? ''}:${this.file.path}:${this.subpath}`, t('embed.sheetMissing', { name: sheetFromSubpath(this.subpath) ?? '' }));
    } catch (e) {
      console.error('[map-weaver] embed failed', this.file.path, e);
      status.remove();
      el.createDiv({ cls: 'mw-error', text: t('embed.error', { name: this.file.name, reason: errorMessage(e) }) });
    }
  }

  private draw(el: HTMLElement, wb: Workbook, sheet: Sheet): void {
    this.renderer?.dispose();
    const renderer = createSheetRenderer(el.ownerDocument);
    this.renderer = renderer;
    const canvas = el.createDiv({ cls: 'mw-canvas' });
    this.canvas = canvas;
    const svg = el.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'svg');
    canvas.appendChild(svg);
    const dark = isDarkTheme(el.ownerDocument);
    const resolveResource = (p: string): Uint8Array | undefined => wb.attachments.get(p);
    renderer.prepare(wb, sheet, { resolveResource, dark });
    const { result } = layoutSheetWithWarnings(sheet, { ...DEFAULT_LAYOUT_OPTIONS, measure: renderer.measure });
    renderer.render(svg, wb, sheet, result, { resolveResource, readOnly: true, dark });
    if (this.ctx.settings.loadWebFonts) {
      const families = usedFamilies(svg);
      if (missingWebFonts(families).length) {
        void loadWebFonts(families, el.ownerDocument).then((loaded) => {
          if (loaded && this.renderer === renderer) void this.loadFile();
        });
      }
    }
    const b = result.bounds;
    const pad = 20;
    svg.setAttribute('viewBox', `${b.x - pad} ${b.y - pad} ${Math.max(1, b.width + pad * 2)} ${Math.max(1, b.height + pad * 2)}`);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

    const open = el.createEl('button', { cls: 'clickable-icon mw-embed-open', attr: { type: 'button', 'aria-label': t('embed.open'), title: t('embed.open') } });
    setIcon(open, 'external-link');
    open.addEventListener('click', (e) => {
      e.stopPropagation();
      void this.openInEditor(e);
    });
    // The SVG scales with its box (viewBox); the observer only re-applies the fit after the box got a size
    // (hidden tabs and collapsed callouts render with size 0 first).
    const ro = new ResizeObserver(() => svg.setAttribute('viewBox', `${b.x - pad} ${b.y - pad} ${Math.max(1, b.width + pad * 2)} ${Math.max(1, b.height + pad * 2)}`));
    ro.observe(canvas);
    this.register(() => ro.disconnect());
  }

  private async openInEditor(e: MouseEvent): Promise<void> {
    e.preventDefault();
    try {
      const mod = e.ctrlKey || e.metaKey;
      const leaf = this.ctx.app.workspace.getLeaf(mod ? 'tab' : false);
      await leaf.openFile(this.file, this.shownSheetId ? { eState: { sheet: this.shownSheetId } } : {});
    } catch (err) {
      console.error('[map-weaver] opening the editor from an embed failed', err);
      new Notice(errorMessage(err));
    }
  }
}

interface EmbedRegistryLike {
  registerExtension?(ext: string, creator: (info: EmbedInfo, file: TFile, subpath?: string) => Component): void;
  unregisterExtension?(ext: string): void;
  embedByExtension?: Record<string, unknown>;
}

interface EmbedInfo {
  app?: App;
  containerEl: HTMLElement;
  linktext?: string;
  sourcePath?: string;
}

/**
 * Registers `![[x.xmind]]` rendering. Uses Obsidian's embed registry when present (reading view and live
 * preview); otherwise a markdown post-processor handles `.internal-embed` elements (reading view).
 */
export function registerEmbeds(ctx: MapWeaverContext): void {
  const plugin = ctx.plugin;
  const registry = (ctx.app as unknown as { embedRegistry?: EmbedRegistryLike }).embedRegistry;
  if (registry?.registerExtension) {
    if (registry.embedByExtension?.[EXTENSION] !== undefined) registry.unregisterExtension?.(EXTENSION);
    registry.registerExtension(EXTENSION, (info, file, subpath) => new XmindEmbed(ctx, info, file, subpath, info.sourcePath));
    plugin.register(() => registry.unregisterExtension?.(EXTENSION));
    return;
  }
  plugin.registerMarkdownPostProcessor((root: HTMLElement, mdCtx: MarkdownPostProcessorContext) => {
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('.internal-embed'))) {
      const src = el.getAttribute('src') ?? '';
      const [path = '', ...rest] = src.split('#');
      if (!path.toLowerCase().endsWith(`.${EXTENSION}`) || el.hasAttribute('data-mw-embed')) continue;
      const file = ctx.app.metadataCache.getFirstLinkpathDest(path, mdCtx.sourcePath);
      if (!file) continue;
      el.setAttribute('data-mw-embed', '1');
      const sub = rest.length ? `#${rest.join('#')}` : undefined;
      const embed = new XmindEmbed(ctx, { containerEl: el }, file, sub, mdCtx.sourcePath);
      mdCtx.addChild(embed as unknown as Parameters<typeof mdCtx.addChild>[0]);
      void embed.loadFile();
    }
  });
}

