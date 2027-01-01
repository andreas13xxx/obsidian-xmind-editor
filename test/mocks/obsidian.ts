/**
 * Minimal stand-in for the `obsidian` module in unit tests. Extend as needed.
 * DOM helpers (createDiv, addClass, ...) are installed on HTMLElement/Element prototypes when a DOM exists
 * (tests that need it use `// @vitest-environment jsdom`).
 */
export class Plugin {
  app: unknown;
  manifest = { id: 'map-weaver', name: 'Map Weaver' };
  data: unknown = null;
  registered: { extensions: string[]; viewType: string }[] = [];
  async loadData(): Promise<unknown> {
    return this.data;
  }
  async saveData(d: unknown): Promise<void> {
    this.data = d;
  }
  registerExtensions(extensions: string[], viewType: string): void {
    this.registered.push({ extensions, viewType });
  }
}
export class Component {
  private cleanups: (() => void)[] = [];
  private children: Component[] = [];
  load(): void {
    this.onload();
  }
  onload(): void {}
  unload(): void {
    for (const c of this.children) c.unload();
    for (const f of this.cleanups.reverse()) f();
    this.cleanups = [];
    this.onunload();
  }
  onunload(): void {}
  register(cb: () => void): void {
    this.cleanups.push(cb);
  }
  addChild<T extends Component>(c: T): T {
    this.children.push(c);
    c.load();
    return c;
  }
  registerEvent(_ref: unknown): void {}
  registerDomEvent(el: EventTarget, type: string, cb: EventListener, opts?: AddEventListenerOptions): void {
    el.addEventListener(type, cb, opts);
    this.register(() => el.removeEventListener(type, cb, opts));
  }
}
export const notices: string[] = [];
export class Notice {
  constructor(public message: string) {
    notices.push(message);
  }
}
export class TFile {
  path = '';
  name = '';
  extension = '';
  basename = '';
  parent: { path: string } | null = null;
  stat = { mtime: 0, size: 0, ctime: 0 };
}
export class TFolder {
  path = '';
}
export function normalizePath(p: string): string {
  return p.replace(/\/+/g, '/').replace(/^\/|\/$/g, '');
}
export function setIcon(el: HTMLElement, icon: string): void {
  el.setAttribute('data-icon', icon);
}
export const moment = { locale: () => 'en' };
export function getLanguage(): string {
  return 'en';
}

export class Menu {
  items: { title: string }[] = [];
  addItem(cb: (i: MenuItem) => void): this {
    const i = new MenuItem();
    cb(i);
    this.items.push({ title: i.title });
    return this;
  }
  addSeparator(): this {
    return this;
  }
  showAtPosition(): this {
    return this;
  }
  showAtMouseEvent(): this {
    return this;
  }
}
export class MenuItem {
  title = '';
  setTitle(t: string): this {
    this.title = t;
    return this;
  }
  setIcon(): this {
    return this;
  }
  setChecked(): this {
    return this;
  }
  setDisabled(): this {
    return this;
  }
  setWarning(): this {
    return this;
  }
  setSection(): this {
    return this;
  }
  onClick(): this {
    return this;
  }
}

export class Modal extends Component {
  contentEl: HTMLElement;
  titleEl: HTMLElement;
  modalEl: HTMLElement;
  constructor(public app: unknown) {
    super();
    this.contentEl = document.createElement('div');
    this.titleEl = document.createElement('div');
    this.modalEl = document.createElement('div');
    this.modalEl.append(this.titleEl, this.contentEl);
  }
  open(): void {
    this.onOpen();
  }
  close(): void {
    this.onClose();
  }
  onOpen(): void {}
  onClose(): void {}
}
export class FuzzySuggestModal<T> extends Modal {
  setPlaceholder(): void {}
  getSuggestions(_q: string): { item: T; match: { score: number; matches: [number, number][] } }[] {
    return [];
  }
}

export class WorkspaceLeaf {}
export class View extends Component {
  containerEl = typeof document === 'undefined' ? (undefined as unknown as HTMLElement) : document.createElement('div');
  contentEl = typeof document === 'undefined' ? (undefined as unknown as HTMLElement) : document.createElement('div');
  app: unknown;
  constructor(public leaf: WorkspaceLeaf) {
    super();
  }
  setEphemeralState(_s: unknown): void {}
  getState(): Record<string, unknown> {
    return {};
  }
  async setState(_s: unknown, _r: unknown): Promise<void> {}
  onPaneMenu(_m: unknown, _s: string): void {}
  onResize(): void {}
}
export class ItemView extends View {
  async onOpen(): Promise<void> {}
  async onClose(): Promise<void> {}
}
export class FileView extends ItemView {
  file: TFile | null = null;
  navigation = true;
  override getState(): Record<string, unknown> {
    return { file: this.file?.path };
  }
  override async setState(_s: unknown, _r: unknown): Promise<void> {}
  async onLoadFile(_f: TFile): Promise<void> {}
  async onUnloadFile(_f: TFile): Promise<void> {}
}

export class Setting {
  constructor(public containerEl: HTMLElement) {}
  setName(): this {
    return this;
  }
  setDesc(): this {
    return this;
  }
  setHeading(): this {
    return this;
  }
  addToggle(): this {
    return this;
  }
  addText(): this {
    return this;
  }
  addDropdown(): this {
    return this;
  }
  addButton(): this {
    return this;
  }
}
export class PluginSettingTab {
  containerEl = typeof document === 'undefined' ? (undefined as unknown as HTMLElement) : document.createElement('div');
  constructor(
    public app: unknown,
    public plugin: unknown,
  ) {}
}

interface DomOpts {
  cls?: string | string[];
  text?: string;
  attr?: Record<string, string | number | boolean | null>;
  type?: string;
  value?: string;
  placeholder?: string;
}

function applyOpts(el: HTMLElement, o?: DomOpts | string): void {
  if (!o) return;
  if (typeof o === 'string') {
    el.className = o;
    return;
  }
  if (o.cls) el.className = Array.isArray(o.cls) ? o.cls.join(' ') : o.cls;
  if (o.text !== undefined) el.textContent = o.text;
  if (o.type) el.setAttribute('type', o.type);
  if (o.value !== undefined) el.setAttribute('value', o.value);
  if (o.placeholder !== undefined) el.setAttribute('placeholder', o.placeholder);
  for (const [k, v] of Object.entries(o.attr ?? {})) if (v !== null) el.setAttribute(k, String(v));
}

/** Installs Obsidian's DOM helpers on Element.prototype. Safe to call twice. */
export function installDomHelpers(): void {
  if (typeof Element === 'undefined') return;
  const P = Element.prototype as unknown as Record<string, unknown>;
  if (P.createDiv) return;
  P.createEl = function (this: HTMLElement, tag: string, o?: DomOpts | string): HTMLElement {
    const el = this.ownerDocument.createElement(tag);
    applyOpts(el, o);
    this.appendChild(el);
    return el;
  };
  P.createDiv = function (this: HTMLElement, o?: DomOpts | string): HTMLElement {
    return (this as unknown as { createEl(t: string, o?: DomOpts | string): HTMLElement }).createEl('div', o);
  };
  P.createSpan = function (this: HTMLElement, o?: DomOpts | string): HTMLElement {
    return (this as unknown as { createEl(t: string, o?: DomOpts | string): HTMLElement }).createEl('span', o);
  };
  P.empty = function (this: Element): void {
    while (this.firstChild) this.removeChild(this.firstChild);
  };
  P.addClass = function (this: Element, ...c: string[]): void {
    this.classList.add(...c);
  };
  P.removeClass = function (this: Element, ...c: string[]): void {
    this.classList.remove(...c);
  };
  P.toggleClass = function (this: Element, c: string, on: boolean): void {
    this.classList.toggle(c, on);
  };
  P.setCssProps = function (this: HTMLElement, props: Record<string, string>): void {
    for (const [k, v] of Object.entries(props)) this.style.setProperty(k, v);
  };
  P.setText = function (this: Element, t: string): void {
    this.textContent = t;
  };
  P.hide = function (this: HTMLElement): void {
    this.style.display = 'none';
  };
  P.show = function (this: HTMLElement): void {
    this.style.display = '';
  };
  P.prepend = P.prepend ?? function () {};
}
installDomHelpers();
