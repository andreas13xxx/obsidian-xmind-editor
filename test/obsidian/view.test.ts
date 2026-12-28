// @vitest-environment jsdom
import { sampleXmind } from '../helpers/sample-map';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TFile } from 'obsidian';
import { notices } from '../mocks/obsidian';
import { createEmptyWorkbook, readWorkbook, writeWorkbook } from '../../src/format/index';
import { CMD, Keymap } from '../../src/interaction/index';
import { normalizeSettings } from '../../src/obsidian/settings';
import { MindMapView } from '../../src/obsidian/view';
import type { MapWeaverContext } from '../../src/obsidian/host';
import { setLang } from '../../src/i18n';
import { ConflictModal } from '../../src/features/conflict-modal';

// jsdom lacks these browser APIs.
class FakeResizeObserver {
  observe(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = FakeResizeObserver;
(globalThis as Record<string, unknown>).CSS = { escape: (s: string) => s.replace(/"/g, '\\"') };

HTMLCanvasElement.prototype.getContext = (() => ({ font: '', measureText: (t: string) => ({ width: t.length * 7 }) })) as never;

const KI = sampleXmind();

function ab(b: Uint8Array): ArrayBuffer {
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}

function setup(initial: Uint8Array) {
  const disk = new Map<string, Uint8Array>([['maps/KI.xmind', initial]]);
  const handlers: Record<string, ((...a: unknown[]) => void)[]> = {};
  const modifyBinary = vi.fn(async (f: TFile, buf: ArrayBuffer) => {
    disk.set(f.path, new Uint8Array(buf.slice(0)));
  });
  const createBinary = vi.fn(async (path: string, buf: ArrayBuffer) => {
    disk.set(path, new Uint8Array(buf.slice(0)));
    const f = new TFile();
    f.path = path;
    return f;
  });
  const app = {
    vault: {
      readBinary: async (f: TFile) => ab(disk.get(f.path)!),
      modifyBinary,
      createBinary,
      getAbstractFileByPath: (p: string) => (disk.has(p) ? {} : null),
      getName: () => 'vault',
      on: (name: string, cb: (...a: unknown[]) => void) => {
        (handlers[name] ??= []).push(cb);
        return {};
      },
    },
    workspace: { on: () => ({}), openLinkText: vi.fn() },
  };
  const settings = normalizeSettings({});
  const ctx = {
    app,
    plugin: {},
    settings,
    keymap: new Keymap({ isMac: false }),
    saveSettings: async () => {},
    noticeOnce: (_k: string, m: string) => void notices.push(m),
  } as unknown as MapWeaverContext;
  const file = new TFile();
  file.path = 'maps/KI.xmind';
  file.name = 'KI.xmind';
  file.basename = 'KI';
  file.extension = 'xmind';
  file.parent = { path: 'maps' } as never;
  const view = new MindMapView({} as never, ctx);
  (view as unknown as { app: unknown }).app = app;
  return { view, file, disk, handlers, modifyBinary, createBinary, settings };
}

async function open(initial: Uint8Array) {
  const s = setup(initial);
  await s.view.onOpen();
  s.view.file = s.file;
  await s.view.onLoadFile(s.file);
  return s;
}

const topicCount = (v: MindMapView): number => v.contentEl.querySelectorAll('.mw-topic').length;

beforeEach(() => {
  setLang('en');
  notices.length = 0;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('MindMapView', () => {
  it('loads a real file and draws its topics', async () => {
    const { view } = await open(KI);
    expect(topicCount(view)).toBeGreaterThan(3);
    expect(view.contentEl.querySelectorAll('.mw-sheet-tab').length).toBeGreaterThan(0);
    expect(view.contentEl.querySelector('.mw-error')).toBeNull();
  });

  it('shows a readable error for a corrupted file and does not touch it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { view, modifyBinary } = await open(new Uint8Array([1, 2, 3, 4]));
    const err = view.contentEl.querySelector('.mw-error');
    expect(err?.textContent).toContain('could not be opened');
    expect(err?.textContent).toContain('maps/KI.xmind');
    expect(modifyBinary).not.toHaveBeenCalled();
  });

  it('autosaves an edit after the delay with a valid workbook', async () => {
    vi.useFakeTimers();
    const { view, modifyBinary, disk } = await open(KI);
    expect(view.runEditorCommand(CMD.addChild)).toBe(true);
    const ed = view.contentEl.querySelector<HTMLElement>('.mw-inline-editor');
    expect(ed).not.toBeNull();
    ed!.textContent = 'Brand new idea';
    ed!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(modifyBinary).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1100);
    expect(modifyBinary).toHaveBeenCalledTimes(1);
    const titles: string[] = [];
    const wb = readWorkbook(disk.get('maps/KI.xmind')!);
    const walk = (t: { title: string; children: { attached: unknown[] } }): void => {
      titles.push(t.title);
      for (const c of t.children.attached) walk(c as never);
    };
    for (const s of wb.sheets) walk(s.rootTopic as never);
    expect(titles).toContain('Brand new idea');
  });

  it('does not autosave when autosave is off, but saves on close', async () => {
    vi.useFakeTimers();
    const { view, modifyBinary, settings } = await open(KI);
    settings.autosave = false;
    view.runEditorCommand(CMD.addChild);
    view.contentEl.querySelector<HTMLElement>('.mw-inline-editor')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    view.runEditorCommand(CMD.addChild);
    view.contentEl.querySelector<HTMLElement>('.mw-inline-editor')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await vi.advanceTimersByTimeAsync(5000);
    expect(modifyBinary).not.toHaveBeenCalled();
    await view.onClose();
    expect(modifyBinary).toHaveBeenCalledTimes(1);
  });

  it('reloads silently (with a Notice) when the file changes and nothing is unsaved', async () => {
    const { view, handlers, disk, file } = await open(KI);
    const before = topicCount(view);
    const other = createEmptyWorkbook('Other');
    disk.set(file.path, writeWorkbook(other));
    for (const h of handlers['modify'] ?? []) h(file);
    await vi.waitFor(() => expect(topicCount(view)).toBe(1));
    expect(before).toBeGreaterThan(1);
    expect(notices.some((n) => n.includes('reloaded'))).toBe(true);
  });

  describe('conflict with unsaved edits', () => {
    async function conflict() {
      const opened: ConflictModal[] = [];
      vi.spyOn(ConflictModal.prototype, 'open').mockImplementation(function (this: ConflictModal) {
        opened.push(this);
      });
      const s = await open(KI);
      s.view.runEditorCommand(CMD.addChild);
      s.view.contentEl.querySelector<HTMLElement>('.mw-inline-editor')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      s.disk.set(s.file.path, writeWorkbook(createEmptyWorkbook('Theirs')));
      for (const h of s.handlers['modify'] ?? []) h(s.file);
      await vi.waitFor(() => expect(opened.length).toBe(1));
      expect(s.modifyBinary).not.toHaveBeenCalled();
      expect(s.view.contentEl.querySelector('.mw-status')?.textContent).toContain('Changed outside');
      const resolve = (c: string | null): void => (opened[0] as unknown as { onResolve(c: string | null): void }).onResolve(c);
      return { ...s, resolve };
    }

    it('keep mine writes our version', async () => {
      const s = await conflict();
      s.resolve('keep-mine');
      await vi.waitFor(() => expect(s.modifyBinary).toHaveBeenCalledTimes(1));
      expect(topicCount(s.view)).toBeGreaterThan(3);
    });

    it('load theirs replaces the editor content and writes nothing', async () => {
      const s = await conflict();
      s.resolve('load-theirs');
      await vi.waitFor(() => expect(topicCount(s.view)).toBe(1));
      expect(s.modifyBinary).not.toHaveBeenCalled();
    });

    it('save copy keeps our version as a new file, then loads theirs', async () => {
      const s = await conflict();
      s.resolve('save-copy');
      await vi.waitFor(() => expect(topicCount(s.view)).toBe(1));
      expect(s.createBinary).toHaveBeenCalledTimes(1);
      expect(s.createBinary.mock.calls[0]![0]).toBe('maps/KI (conflict copy).xmind');
      expect(s.modifyBinary).not.toHaveBeenCalled();
    });

    it('dismissing the dialog keeps the conflict state and blocks silent overwrites', async () => {
      const s = await conflict();
      s.resolve(null);
      expect(s.view.contentEl.querySelector('.mw-status')?.textContent).toContain('Changed outside');
      expect(s.modifyBinary).not.toHaveBeenCalled();
    });
  });

  it('ignores its own write', async () => {
    vi.useFakeTimers();
    const { view, handlers, file, modifyBinary } = await open(KI);
    view.runEditorCommand(CMD.addChild);
    view.contentEl.querySelector<HTMLElement>('.mw-inline-editor')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await vi.advanceTimersByTimeAsync(1100);
    expect(modifyBinary).toHaveBeenCalledTimes(1);
    const n = notices.length;
    for (const h of handlers['modify'] ?? []) h(file);
    await vi.advanceTimersByTimeAsync(50);
    expect(notices.length).toBe(n);
    expect(view.contentEl.querySelector('.mw-status')?.textContent).toContain('Saved');
  });

  it('reports a failing save instead of dropping the edit', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { view, modifyBinary } = await open(KI);
    modifyBinary.mockRejectedValueOnce(new Error('disk full'));
    view.runEditorCommand(CMD.addChild);
    view.contentEl.querySelector<HTMLElement>('.mw-inline-editor')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await vi.advanceTimersByTimeAsync(1100);
    expect(notices.some((n) => n.includes('disk full'))).toBe(true);
    expect(view.contentEl.querySelector('.mw-status')?.textContent).toContain('Not saved');
    await view.saveNow(true);
    expect(modifyBinary).toHaveBeenCalledTimes(2);
    expect(view.contentEl.querySelector('.mw-status')?.textContent).toContain('Saved');
  });
});
