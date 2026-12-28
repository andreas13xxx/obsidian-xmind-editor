import { CMD } from './commands';

/**
 * Hotkey syntax: modifiers and a key joined by "+", e.g. "Mod+Shift+Enter", "Tab", "Alt+ArrowUp", "Mod+/".
 * "Mod" is Cmd on macOS and Ctrl elsewhere. Keys are `KeyboardEvent.key` names, letters in lower case;
 * the space bar is "Space".
 */
export type Hotkey = string;
export type KeymapConfig = Record<string, Hotkey[]>;

/** Subset of KeyboardEvent the keymap and controller need (also satisfied by plain test objects). */
export interface KeyEventLike {
  key: string;
  code?: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  isComposing?: boolean;
  preventDefault?(): void;
}

/** XMind desktop shortcuts. The user can override any command. */
export const DEFAULT_KEYMAP: Readonly<KeymapConfig> = {
  [CMD.addChild]: ['Tab'],
  [CMD.addSibling]: ['Enter'],
  [CMD.addSiblingBefore]: ['Shift+Enter'],
  [CMD.addParent]: ['Mod+Shift+Enter'],
  [CMD.delete]: ['Delete', 'Backspace'],
  [CMD.edit]: ['F2', 'Space'],
  [CMD.editNote]: ['Mod+Enter', 'F4'],
  [CMD.editLink]: ['Mod+k'],
  [CMD.toggleFold]: ['Mod+/'],
  [CMD.foldAll]: ['Mod+Shift+ArrowUp'],
  [CMD.unfoldAll]: ['Mod+Shift+ArrowDown'],
  [CMD.navUp]: ['ArrowUp'],
  [CMD.navDown]: ['ArrowDown'],
  [CMD.navLeft]: ['ArrowLeft'],
  [CMD.navRight]: ['ArrowRight'],
  [CMD.selectAll]: ['Mod+a'],
  [CMD.selectSiblings]: ['Mod+Shift+a'],
  [CMD.moveUp]: ['Alt+ArrowUp'],
  [CMD.moveDown]: ['Alt+ArrowDown'],
  [CMD.addSummary]: ['Mod+]'],
  [CMD.addBoundary]: ['Mod+Shift+b'],
  [CMD.toggleTaskDone]: ['Mod+Shift+d'],
  [CMD.undo]: ['Mod+z'],
  [CMD.redo]: ['Mod+Shift+z', 'Mod+y'],
  [CMD.copy]: ['Mod+c'],
  [CMD.cut]: ['Mod+x'],
  [CMD.paste]: ['Mod+v'],
};

interface ParsedHotkey {
  mod: boolean;
  ctrl: boolean;
  meta: boolean;
  shift: boolean;
  alt: boolean;
  key: string;
}

const KEY_ALIASES: Record<string, string> = {
  esc: 'Escape',
  del: 'Delete',
  return: 'Enter',
  space: 'Space',
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
};

export function parseHotkey(hotkey: Hotkey): ParsedHotkey {
  const parts = hotkey.split('+');
  // "Mod++" would be the plus key itself: the last empty part means "+".
  const key = parts[parts.length - 1] === '' ? '+' : parts.pop()!;
  if (parts[parts.length - 1] === '') parts.pop();
  const p: ParsedHotkey = { mod: false, ctrl: false, meta: false, shift: false, alt: false, key: '' };
  for (const raw of parts) {
    const m = raw.trim().toLowerCase();
    if (m === 'mod') p.mod = true;
    else if (m === 'ctrl' || m === 'control') p.ctrl = true;
    else if (m === 'meta' || m === 'cmd' || m === 'command') p.meta = true;
    else if (m === 'shift') p.shift = true;
    else if (m === 'alt' || m === 'option') p.alt = true;
    else throw new Error(`Unknown modifier "${raw}" in hotkey "${hotkey}"`);
  }
  const k = key.trim();
  if (!k) throw new Error(`Hotkey "${hotkey}" has no key`);
  p.key = KEY_ALIASES[k.toLowerCase()] ?? (k.length === 1 ? k.toLowerCase() : k);
  return p;
}

function isLetter(k: string): boolean {
  return k.length === 1 && k.toLowerCase() !== k.toUpperCase();
}

/** Key name of an event in the hotkey syntax. */
export function eventKey(ev: KeyEventLike): string {
  if (ev.key === ' ') return 'Space';
  return ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
}

const CODE_CHARS: Record<string, string> = {
  Slash: '/',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Comma: ',',
  Period: '.',
  Semicolon: ';',
  Quote: "'",
  Minus: '-',
  Equal: '=',
  Backquote: '`',
};

function matches(ev: KeyEventLike, hk: ParsedHotkey, isMac: boolean): boolean {
  const meta = !!ev.metaKey;
  const ctrl = !!ev.ctrlKey;
  const wantMeta = hk.meta || (hk.mod && isMac);
  const wantCtrl = hk.ctrl || (hk.mod && !isMac);
  if (meta !== wantMeta || ctrl !== wantCtrl || !!ev.altKey !== hk.alt) return false;
  const k = eventKey(ev);
  // Symbol keys: the layout decides whether Shift is needed ("/" is Shift+7 on a German keyboard),
  // so when the produced character is the wanted one, Shift is not compared.
  const symbol = hk.key.length === 1 && !isLetter(hk.key) && !/\d/.test(hk.key);
  if (symbol) {
    const viaCode = ev.code ? CODE_CHARS[ev.code] : undefined;
    if (k === hk.key) return true;
    return viaCode === hk.key && !!ev.shiftKey === hk.shift;
  }
  return k === hk.key && !!ev.shiftKey === hk.shift;
}

export function detectMac(): boolean {
  const nav = typeof window === 'undefined' ? undefined : (window as { navigator?: { platform?: string; userAgent?: string } }).navigator; // no window in node tests
  return /mac|iphone|ipad/i.test(nav?.platform ?? nav?.userAgent ?? '');
}

export interface KeymapOptions {
  /** User overrides: commandId -> hotkeys. A listed command replaces its default hotkeys; [] unbinds it. */
  overrides?: KeymapConfig;
  isMac?: boolean;
}

export class Keymap {
  readonly isMac: boolean;
  private map: KeymapConfig = {};
  private parsed: { id: string; hk: ParsedHotkey }[] = [];

  constructor(opts: KeymapOptions = {}) {
    this.isMac = opts.isMac ?? detectMac();
    this.setOverrides(opts.overrides ?? {});
  }

  setOverrides(overrides: KeymapConfig): void {
    const map: KeymapConfig = { ...DEFAULT_KEYMAP, ...overrides };
    const parsed: { id: string; hk: ParsedHotkey }[] = [];
    for (const [id, keys] of Object.entries(map)) for (const k of keys) parsed.push({ id, hk: parseHotkey(k) });
    this.map = map;
    this.parsed = parsed;
  }

  /** Effective hotkeys of a command. */
  hotkeysFor(id: string): Hotkey[] {
    return this.map[id] ?? [];
  }

  /** Command bound to a keyboard event, if any. */
  resolve(ev: KeyEventLike): string | undefined {
    return this.parsed.find(({ hk }) => matches(ev, hk, this.isMac))?.id;
  }

  /** Human-readable form, e.g. "⌘⇧Enter" on macOS, "Ctrl+Shift+Enter" elsewhere. */
  format(hotkey: Hotkey): string {
    const hk = parseHotkey(hotkey);
    const key = hk.key.length === 1 ? hk.key.toUpperCase() : hk.key;
    if (this.isMac) {
      return `${hk.ctrl ? '⌃' : ''}${hk.alt ? '⌥' : ''}${hk.shift ? '⇧' : ''}${hk.meta || hk.mod ? '⌘' : ''}${key}`;
    }
    return [hk.ctrl || hk.mod ? 'Ctrl' : '', hk.meta ? 'Meta' : '', hk.alt ? 'Alt' : '', hk.shift ? 'Shift' : '', key].filter(Boolean).join('+');
  }

  /** Hotkeys bound to more than one command (after overrides). */
  conflicts(): { hotkey: Hotkey; commands: string[] }[] {
    const seen = new Map<string, string[]>();
    for (const [id, keys] of Object.entries(this.map)) {
      for (const k of keys) {
        const hk = parseHotkey(k);
        const norm = [hk.mod || (this.isMac ? hk.meta : hk.ctrl) ? 'mod' : '', hk.ctrl && !hk.mod ? 'ctrl' : '', hk.shift ? 'shift' : '', hk.alt ? 'alt' : '', hk.key].join('|');
        seen.set(norm, [...(seen.get(norm) ?? []), id]);
      }
    }
    return [...seen.entries()].filter(([, ids]) => ids.length > 1).map(([n, commands]) => ({ hotkey: n, commands }));
  }
}

/** True for a key press that types a character (no Ctrl/Cmd), used by type-to-edit. */
export function isPrintableKey(ev: KeyEventLike): boolean {
  return ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey;
}
