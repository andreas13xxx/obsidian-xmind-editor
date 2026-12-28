import type { App, Plugin } from 'obsidian';
import type { Keymap } from './deps';
import type { MapWeaverSettings } from './settings';

export const VIEW_TYPE = 'map-weaver-view';
export const PLUGIN_ID = 'map-weaver';
export const EXTENSION = 'xmind';

/** Shared services of the plugin, handed to views and embeds. */
export interface MapWeaverContext {
  readonly app: App;
  readonly plugin: Plugin;
  readonly settings: MapWeaverSettings;
  readonly keymap: Keymap;
  saveSettings(): Promise<void>;
  /** Shows a Notice once per key for the lifetime of the plugin (e.g. unknown structures per file). */
  noticeOnce(key: string, message: string): void;
}

export function isDarkTheme(doc: Document = activeDocument): boolean {
  return doc.body.classList.contains('theme-dark');
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Exact ArrayBuffer for the vault API (a Uint8Array may be a view into a larger buffer). */
export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
