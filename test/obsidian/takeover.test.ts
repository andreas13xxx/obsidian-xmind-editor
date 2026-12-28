import { describe, expect, it, vi } from 'vitest';
import { currentOwner, guessPlugin, takeOverExtension } from '../../src/obsidian/takeover';
import type { ViewRegistryLike } from '../../src/obsidian/takeover';

const plugins = [
  { id: 'obsidian-xmind', name: 'XMind Viewer' },
  { id: 'other', name: 'Other' },
];

function registry(owner?: string, removable = true): ViewRegistryLike & { typeByExtension: Record<string, string> } {
  const r = {
    typeByExtension: (owner ? { xmind: owner } : {}) as Record<string, string>,
    unregisterExtensions: vi.fn((exts: string[]) => {
      if (removable) for (const e of exts) delete r.typeByExtension[e];
    }),
  };
  return r;
}

describe('takeOverExtension', () => {
  it('does nothing when the extension is free', () => {
    const r = registry();
    expect(takeOverExtension(r, 'xmind', 'map-weaver-view', plugins)).toEqual({ replaced: false, blocked: false });
    expect(r.unregisterExtensions).not.toHaveBeenCalled();
  });

  it('ignores our own registration', () => {
    const r = registry('map-weaver-view');
    expect(takeOverExtension(r, 'xmind', 'map-weaver-view').replaced).toBe(false);
    expect(r.unregisterExtensions).not.toHaveBeenCalled();
  });

  it('unregisters another plugin and names it', () => {
    const r = registry('obsidian-xmind-view');
    const res = takeOverExtension(r, 'xmind', 'map-weaver-view', plugins);
    expect(r.unregisterExtensions).toHaveBeenCalledWith(['xmind']);
    expect(res).toEqual({ previousViewType: 'obsidian-xmind-view', previousPlugin: 'XMind Viewer', replaced: true, blocked: false });
  });

  it('falls back to the view type when the plugin is unknown', () => {
    const res = takeOverExtension(registry('mystery'), 'xmind', 'map-weaver-view', plugins);
    expect(res.previousPlugin).toBeUndefined();
    expect(res.replaced).toBe(true);
  });

  it('reports blocked when the registry cannot unregister', () => {
    const res = takeOverExtension({ typeByExtension: { xmind: 'x-view' } }, 'xmind', 'map-weaver-view');
    expect(res).toMatchObject({ replaced: false, blocked: true, previousViewType: 'x-view' });
  });

  it('reports blocked when the owner is still there after unregistering', () => {
    const res = takeOverExtension(registry('x-view', false), 'xmind', 'map-weaver-view');
    expect(res.blocked).toBe(true);
    expect(res.replaced).toBe(false);
  });

  it('works without a registry', () => {
    expect(takeOverExtension(undefined, 'xmind', 'v')).toEqual({ replaced: false, blocked: false });
  });

  it('reads the owner through getTypeByExtension too', () => {
    expect(currentOwner({ getTypeByExtension: (e) => (e === 'xmind' ? 'abc' : undefined) }, 'xmind')).toBe('abc');
  });
});

describe('guessPlugin', () => {
  it('matches by id inside the view type', () => {
    expect(guessPlugin('obsidian-xmind-view', plugins)?.id).toBe('obsidian-xmind');
  });
  it('returns undefined for no match', () => {
    expect(guessPlugin('zzz', plugins)).toBeUndefined();
  });
});
