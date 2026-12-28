// Obsidian provides `activeDocument`/`activeWindow`; mirror them in tests.
const g = globalThis as Record<string, unknown>;
if (typeof document !== 'undefined') g.activeDocument = document;
if (typeof window === 'undefined') g.window = globalThis;
g.activeWindow = g.window;
