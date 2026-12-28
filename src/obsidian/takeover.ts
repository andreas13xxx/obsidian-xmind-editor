/**
 * Detects another plugin that already handles an extension and takes it over.
 * Uses Obsidian's undocumented view registry (`app.viewRegistry`), so every access is checked.
 */
export interface ViewRegistryLike {
  typeByExtension?: Record<string, string>;
  getTypeByExtension?(ext: string): string | undefined;
  unregisterExtensions?(exts: string[]): void;
}

export interface TakeoverResult {
  /** View type that owned the extension before us (undefined = free). */
  previousViewType?: string;
  /** Display name of the owning plugin, when it could be found. */
  previousPlugin?: string;
  /** True when we removed the previous registration. */
  replaced: boolean;
  /** True when someone else owns the extension and we could not remove it. */
  blocked: boolean;
}

export interface PluginInfo {
  id: string;
  name: string;
}

export function currentOwner(registry: ViewRegistryLike | undefined, ext: string): string | undefined {
  if (!registry) return undefined;
  return registry.typeByExtension?.[ext] ?? registry.getTypeByExtension?.(ext) ?? undefined;
}

/** Best-effort mapping of a view type to the plugin that registered it (by id/name appearing in the type). */
export function guessPlugin(viewType: string, plugins: readonly PluginInfo[]): PluginInfo | undefined {
  const vt = viewType.toLowerCase();
  const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const nvt = norm(viewType);
  return (
    plugins.find((p) => vt.includes(p.id.toLowerCase())) ??
    plugins.find((p) => nvt.includes(norm(p.id)) || nvt.includes(norm(p.name))) ??
    plugins.find((p) => norm(p.id).includes(nvt) && nvt.length >= 4)
  );
}

/**
 * Frees `ext` if another view type owns it. `ownViewType` is ignored (our own earlier registration
 * after a reload). Does not register ours: the caller does that after a successful result.
 */
export function takeOverExtension(registry: ViewRegistryLike | undefined, ext: string, ownViewType: string, plugins: readonly PluginInfo[] = []): TakeoverResult {
  const prev = currentOwner(registry, ext);
  if (!prev || prev === ownViewType) return { replaced: false, blocked: false };
  const base: Pick<TakeoverResult, 'previousViewType' | 'previousPlugin'> = { previousViewType: prev };
  const owner = guessPlugin(prev, plugins);
  const named = owner ? { ...base, previousPlugin: owner.name } : base;
  if (typeof registry?.unregisterExtensions !== 'function') return { ...named, replaced: false, blocked: true };
  registry.unregisterExtensions([ext]);
  const still = currentOwner(registry, ext);
  return { ...named, replaced: !still, blocked: !!still };
}
