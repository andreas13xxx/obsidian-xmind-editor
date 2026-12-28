// @vitest-environment jsdom
import { sampleXmind } from '../helpers/sample-map';
import { describe, expect, it, vi } from 'vitest';
import { TFile } from 'obsidian';
import { Keymap } from '../../src/interaction/index';
import { XmindEmbed } from '../../src/obsidian/embed';
import { normalizeSettings } from '../../src/obsidian/settings';
import type { MapWeaverContext } from '../../src/obsidian/host';

class FakeResizeObserver {
  observe(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = FakeResizeObserver;
HTMLCanvasElement.prototype.getContext = (() => ({ font: '', measureText: (t: string) => ({ width: t.length * 7 }) })) as never;

const bytes = sampleXmind();

function make(alt: string | null, subpath?: string) {
  const file = new TFile();
  file.path = 'KI.xmind';
  file.name = 'KI.xmind';
  file.stat = { mtime: 1, size: bytes.length, ctime: 1 };
  const leaf = { openFile: vi.fn(async () => {}) };
  const ctx = {
    app: {
      vault: { readBinary: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), on: () => ({}) },
      workspace: { getLeaf: () => leaf },
    },
    plugin: {},
    settings: normalizeSettings({}),
    keymap: new Keymap({ isMac: false }),
    saveSettings: async () => {},
    noticeOnce: vi.fn(),
  } as unknown as MapWeaverContext;
  const el = document.createElement('div');
  if (alt) el.setAttribute('alt', alt);
  const embed = new XmindEmbed(ctx, { containerEl: el }, file, subpath, 'note.md');
  return { embed, el, leaf, ctx };
}

describe('XmindEmbed', () => {
  it('renders read-only, with default height and the plugin id on the host', async () => {
    const { embed, el } = make(null);
    embed.load();
    await embed.loadFile();
    expect(el.getAttribute('data-plugin-id')).toBe('map-weaver');
    expect(el.style.height).toBe('400px');
    expect(el.querySelectorAll('.mw-topic').length).toBeGreaterThan(3);
    expect(el.querySelector('svg')?.classList.contains('mw-readonly')).toBe(true);
    expect(el.querySelector('svg')?.getAttribute('viewBox')).toBeTruthy();
  });

  it('takes the height from |250', async () => {
    const { embed, el } = make('250');
    await embed.loadFile();
    expect(el.style.height).toBe('250px');
  });

  it('opens the editor at the shown sheet on click', async () => {
    const { embed, el, leaf } = make(null);
    embed.load();
    await embed.loadFile();
    el.click();
    await vi.waitFor(() => expect(leaf.openFile).toHaveBeenCalled());
    expect((leaf.openFile.mock.calls[0] as unknown[])[1]).toMatchObject({ eState: { sheet: expect.any(String) } });
  });

  it('warns once about a missing sheet and shows the first', async () => {
    const { embed, ctx } = make(null, '#Does not exist');
    await embed.loadFile();
    expect(ctx.noticeOnce).toHaveBeenCalled();
  });

  it('shows an error box for a broken file instead of throwing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { embed, el, ctx } = make(null);
    (ctx.app.vault as unknown as { readBinary: () => Promise<ArrayBuffer> }).readBinary = async () => new Uint8Array([1, 2, 3]).buffer;
    (embed as unknown as { file: TFile }).file.stat.mtime = 99; // bypass the workbook cache
    await embed.loadFile();
    expect(el.querySelector('.mw-error')?.textContent).toContain('KI.xmind');
  });
});
