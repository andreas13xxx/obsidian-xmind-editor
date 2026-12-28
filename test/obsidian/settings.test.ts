import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, normalizeSettings } from '../../src/obsidian/settings';

describe('settings', () => {
  it('has the agreed defaults', () => {
    const s = normalizeSettings(undefined);
    expect(s.autosave).toBe(true);
    expect(s.autosaveDelayMs).toBe(1000);
    expect(s.warnOnExternalChange).toBe(true);
    expect(s).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps valid stored values', () => {
    const s = normalizeSettings({ autosave: false, autosaveDelayMs: 2500, warnOnExternalChange: false, brainstormMinutes: 10, embedHeight: 300 });
    expect(s).toMatchObject({ autosave: false, autosaveDelayMs: 2500, warnOnExternalChange: false, brainstormMinutes: 10, embedHeight: 300 });
  });

  it('repairs wrong types and clamps ranges', () => {
    const s = normalizeSettings({ autosave: 'yes', autosaveDelayMs: 5, embedHeight: 'x', brainstormMinutes: 9999, keymapOverrides: { a: ['Tab'], b: 'oops' }, extensionConflict: { plugin: 1 } });
    expect(s.autosave).toBe(true);
    expect(s.autosaveDelayMs).toBe(200);
    expect(s.embedHeight).toBe(400);
    expect(s.brainstormMinutes).toBe(180);
    expect(s.keymapOverrides).toEqual({ a: ['Tab'] });
    expect(s.extensionConflict).toBeNull();
  });

  it('does not share the default override object', () => {
    const a = normalizeSettings({});
    a.keymapOverrides['x'] = ['Tab'];
    expect(normalizeSettings({}).keymapOverrides).toEqual({});
  });
});
