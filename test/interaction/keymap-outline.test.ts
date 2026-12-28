import { describe, expect, it } from 'vitest';
import { CMD, COMMAND_DEFS, DEFAULT_KEYMAP, Keymap, commandLabel, parseOutline, toMarkdown, toPlainOutline } from '../../src/interaction';
import { makeWorkbook, sheetOf, topic } from '../model/helpers';

const ev = (key: string, mods: Partial<{ metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; code: string }> = {}) => ({
  key,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
});

describe('Keymap', () => {
  const mac = new Keymap({ isMac: true });
  const win = new Keymap({ isMac: false });

  it('maps the XMind keys', () => {
    expect(win.resolve(ev('Tab'))).toBe(CMD.addChild);
    expect(win.resolve(ev('Enter'))).toBe(CMD.addSibling);
    expect(win.resolve(ev('Enter', { shiftKey: true }))).toBe(CMD.addSiblingBefore);
    expect(win.resolve(ev(' '))).toBe(CMD.edit);
    expect(win.resolve(ev('F2'))).toBe(CMD.edit);
    expect(win.resolve(ev('Delete'))).toBe(CMD.delete);
    expect(win.resolve(ev('ArrowLeft'))).toBe(CMD.navLeft);
    expect(win.resolve(ev('Enter', { ctrlKey: true }))).toBe(CMD.editNote);
  });

  it('Mod is Cmd on macOS and Ctrl elsewhere', () => {
    expect(mac.resolve(ev('z', { metaKey: true }))).toBe(CMD.undo);
    expect(mac.resolve(ev('z', { ctrlKey: true }))).toBeUndefined();
    expect(win.resolve(ev('z', { ctrlKey: true }))).toBe(CMD.undo);
    expect(win.resolve(ev('z', { metaKey: true }))).toBeUndefined();
    expect(mac.resolve(ev('Z', { metaKey: true, shiftKey: true }))).toBe(CMD.redo);
    expect(win.resolve(ev('y', { ctrlKey: true }))).toBe(CMD.redo);
  });

  it('matches symbol keys independent of the layout', () => {
    expect(win.resolve(ev('/', { ctrlKey: true, code: 'Slash' }))).toBe(CMD.toggleFold);
    // German layout: "/" is Shift+7
    expect(win.resolve(ev('/', { ctrlKey: true, shiftKey: true, code: 'Digit7' }))).toBe(CMD.toggleFold);
    expect(win.resolve(ev(']', { ctrlKey: true, code: 'BracketRight' }))).toBe(CMD.addSummary);
  });

  it('applies user overrides', () => {
    const km = new Keymap({ isMac: false, overrides: { [CMD.addChild]: ['Mod+i'], [CMD.delete]: [] } });
    expect(km.resolve(ev('Tab'))).toBeUndefined();
    expect(km.resolve(ev('i', { ctrlKey: true }))).toBe(CMD.addChild);
    expect(km.resolve(ev('Delete'))).toBeUndefined();
    km.setOverrides({});
    expect(km.resolve(ev('Tab'))).toBe(CMD.addChild);
  });

  it('rejects broken hotkeys and formats them for display', () => {
    expect(() => new Keymap({ overrides: { [CMD.undo]: ['Hyper+z'] } })).toThrow(/modifier/);
    expect(mac.format('Mod+Shift+Enter')).toBe('⇧⌘Enter');
    expect(win.format('Mod+Shift+Enter')).toBe('Ctrl+Shift+Enter');
  });

  it('default map has no conflicts and every command has de + en labels', () => {
    expect(win.conflicts()).toEqual([]);
    for (const id of Object.keys(DEFAULT_KEYMAP)) {
      expect(commandLabel(id, 'de')).toBeTruthy();
      expect(commandLabel(id, 'en')).toBeTruthy();
    }
    for (const d of COMMAND_DEFS) expect(d.id.startsWith('mw:')).toBe(true);
    expect(() => commandLabel('mw:nope')).toThrow();
  });
});

describe('parseOutline', () => {
  it('parses markdown lists with nesting', () => {
    const t = '- A\n  - A1\n  - A2\n- B\n    - B1\n\n* C';
    expect(parseOutline(t)).toEqual([
      { title: 'A', children: [{ title: 'A1', children: [] }, { title: 'A2', children: [] }] },
      { title: 'B', children: [{ title: 'B1', children: [] }] },
      { title: 'C', children: [] },
    ]);
  });
  it('parses tabs, numbered lists, task boxes and CRLF', () => {
    const r = parseOutline('1. One\r\n\t- [x] Two\r\n\t\t+ Three\r\n2) Four');
    expect(r.map((n) => n.title)).toEqual(['One', 'Four']);
    expect(r[0]!.children[0]!.title).toBe('Two');
    expect(r[0]!.children[0]!.children[0]!.title).toBe('Three');
  });
  it('treats headings as outer levels and lists as their children', () => {
    const r = parseOutline('# Root\n## H2\n- a\n  - b\n## H2b\n- c');
    expect(r).toHaveLength(1);
    expect(r[0]!.children.map((c) => c.title)).toEqual(['H2', 'H2b']);
    expect(r[0]!.children[0]!.children[0]!.children[0]!.title).toBe('b');
    expect(r[0]!.children[1]!.children[0]!.title).toBe('c');
  });
  it('plain lines become siblings; empty input gives nothing', () => {
    expect(parseOutline('x\ny').map((n) => n.title)).toEqual(['x', 'y']);
    expect(parseOutline('  \n\n')).toEqual([]);
  });
  it('re-indenting to a shallower unknown level attaches to the nearest ancestor', () => {
    const r = parseOutline('a\n      b\n   c');
    expect(r).toHaveLength(1);
    expect(r[0]!.children.map((n) => n.title)).toEqual(['b', 'c']);
  });
});

describe('toMarkdown', () => {
  it('exports root heading and nested list and parses back', () => {
    const wb = makeWorkbook();
    const s = sheetOf(wb);
    s.rootTopic.children.detached.push(topic('f', 'Float', [topic('f1', 'F1')]));
    const md = toMarkdown(s);
    expect(md).toBe('# Root\n\n- A\n  - A1\n  - A2\n- B\n  - B1\n- C\n\n## Float\n\n- F1\n');
    const back = parseOutline(md);
    expect(back[0]!.title).toBe('Root');
    // "## Float" is a heading below the root heading, so it comes back as a child.
    expect(back[0]!.children.map((c) => c.title)).toEqual(['A', 'B', 'C', 'Float']);
  });
  it('plain outline uses tabs', () => {
    const s = sheetOf(makeWorkbook());
    expect(toPlainOutline(s.rootTopic.children.attached.slice(0, 1))).toBe('A\n\tA1\n\tA2');
  });
});
