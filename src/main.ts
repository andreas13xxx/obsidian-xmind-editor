import { Plugin } from 'obsidian';

/**
 * Wiring only. Real setup lives in src/obsidian/.
 */
export default class MapWeaverPlugin extends Plugin {
  override async onload(): Promise<void> {
    const { setupPlugin } = await import('./obsidian/setup');
    await setupPlugin(this);
  }
}
