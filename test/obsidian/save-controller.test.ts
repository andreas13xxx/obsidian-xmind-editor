import { describe, expect, it } from 'vitest';
import { SaveController } from '../../src/obsidian/save-controller';

const make = (warn = true) => new SaveController({ warnOnExternalChange: warn });

describe('SaveController', () => {
  it('goes clean -> dirty -> saving -> clean', () => {
    const c = make();
    expect(c.state).toBe('clean');
    expect(c.markDirty()).toBe(true);
    expect(c.state).toBe('dirty');
    expect(c.beginSave()).toBe(true);
    expect(c.state).toBe('saving');
    expect(c.saveSucceeded()).toBe(false);
    expect(c.state).toBe('clean');
  });

  it('does not write a clean file unless forced', () => {
    const c = make();
    expect(c.beginSave()).toBe(false);
    expect(c.beginSave(true)).toBe(true);
  });

  it('edits during a save keep the state dirty and ask for another save', () => {
    const c = make();
    c.markDirty();
    c.beginSave();
    expect(c.markDirty()).toBe(false);
    expect(c.saveSucceeded()).toBe(true);
    expect(c.state).toBe('dirty');
    expect(c.hasUnsavedChanges).toBe(true);
  });

  it('a failed save stays unsaved and can be retried', () => {
    const c = make();
    c.markDirty();
    c.beginSave();
    c.saveFailed();
    expect(c.state).toBe('error');
    expect(c.hasUnsavedChanges).toBe(true);
    expect(c.beginSave()).toBe(true);
    c.saveSucceeded();
    expect(c.state).toBe('clean');
  });

  it('refuses a second concurrent save', () => {
    const c = make();
    c.markDirty();
    expect(c.beginSave()).toBe(true);
    expect(c.beginSave()).toBe(false);
  });

  describe('external changes', () => {
    it('ignores our own write', () => {
      const c = make();
      c.markDirty();
      expect(c.externalChange(true)).toBe('ignore');
      expect(c.state).toBe('dirty');
    });

    it('reloads silently when there are no local edits', () => {
      expect(make().externalChange(false)).toBe('reload');
    });

    it('prompts when there are unsaved edits and blocks saving until resolved', () => {
      const c = make();
      c.markDirty();
      expect(c.externalChange(false)).toBe('prompt');
      expect(c.state).toBe('conflict');
      expect(c.beginSave()).toBe(false);
      expect(c.markDirty()).toBe(false);
      expect(c.externalChange(false)).toBe('ignore');
    });

    it('prompts after a failed save too', () => {
      const c = make();
      c.markDirty();
      c.beginSave();
      c.saveFailed();
      expect(c.externalChange(false)).toBe('prompt');
    });

    it('keeps local edits when the warning is off', () => {
      const c = make(false);
      c.markDirty();
      expect(c.externalChange(false)).toBe('keep-local');
      expect(c.state).toBe('dirty');
    });

    it.each([
      ['keep-mine', 'save-now'],
      ['load-theirs', 'reload'],
      ['save-copy', 'copy-then-reload'],
    ] as const)('resolves %s as %s and keeps edits until the action completes', (choice, expected) => {
      const c = make();
      c.markDirty();
      c.externalChange(false);
      expect(c.resolveConflict(choice)).toBe(expected);
      expect(c.hasUnsavedChanges).toBe(true);
      c.loaded();
      expect(c.state).toBe('clean');
    });

    it('rejects resolving without a conflict', () => {
      expect(() => make().resolveConflict('keep-mine')).toThrow();
    });
  });
});
