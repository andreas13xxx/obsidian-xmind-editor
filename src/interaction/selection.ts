import { childList, findTopic, locate, walk } from '../model/index';
import type { Sheet } from '../model/index';

/** Selected topic ids in selection order. The anchor is the start of shift-range selection. */
export class Selection {
  private list: string[] = [];
  private anchorId: string | undefined;
  private listeners = new Set<() => void>();

  get ids(): readonly string[] {
    return this.list;
  }
  /** The most recently selected topic (target of keyboard actions). */
  get primary(): string | undefined {
    return this.list[this.list.length - 1];
  }
  get anchor(): string | undefined {
    return this.anchorId;
  }
  get size(): number {
    return this.list.length;
  }
  has(id: string): boolean {
    return this.list.includes(id);
  }

  onChange(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  private commit(next: string[], anchor: string | undefined): void {
    const same = next.length === this.list.length && next.every((x, i) => x === this.list[i]) && anchor === this.anchorId;
    this.list = next;
    this.anchorId = anchor;
    if (!same) for (const l of [...this.listeners]) l();
  }

  /** Single selection; also sets the anchor. */
  select(id: string): void {
    this.commit([id], id);
  }
  set(ids: readonly string[], anchor?: string): void {
    const uniq = [...new Set(ids)];
    this.commit(uniq, anchor ?? uniq[uniq.length - 1]);
  }
  add(id: string): void {
    this.commit([...this.list.filter((x) => x !== id), id], id);
  }
  remove(id: string): void {
    this.commit(this.list.filter((x) => x !== id), this.anchorId === id ? this.list.filter((x) => x !== id).pop() : this.anchorId);
  }
  /** Ctrl/Cmd+click. */
  toggle(id: string): void {
    if (this.has(id)) this.remove(id);
    else this.add(id);
  }
  clear(): void {
    this.commit([], undefined);
  }

  /** Shift+click: selects the siblings between the anchor and `id` (or just `id` when they are not siblings). */
  selectRangeTo(sheet: Sheet, id: string): void {
    const anchor = this.anchorId;
    const a = anchor ? locate(sheet, anchor) : undefined;
    const b = locate(sheet, id);
    if (!anchor || !a || !b || a.parent !== b.parent || a.kind !== b.kind) {
      this.select(id);
      return;
    }
    const sibs = childList(a.parent, a.kind) ?? [];
    const lo = Math.min(a.index, b.index);
    const hi = Math.max(a.index, b.index);
    this.commit(sibs.slice(lo, hi + 1).map((t) => t.id), anchor);
  }

  /** All siblings of the primary topic (including itself). The root has none: it stays selected. */
  selectSiblings(sheet: Sheet): void {
    const p = this.primary;
    if (!p) return;
    const loc = locate(sheet, p);
    if (!loc) return;
    const ids = (childList(loc.parent, loc.kind) ?? []).map((t) => t.id);
    this.commit(ids, p);
  }

  /** Every topic of the sheet; `only` restricts it (e.g. to the visible topics of the layout). */
  selectAll(sheet: Sheet, only?: ReadonlySet<string>): void {
    const ids: string[] = [];
    walk(sheet.rootTopic, (t) => {
      if (!only || only.has(t.id)) ids.push(t.id);
    });
    this.commit(ids, this.primary ?? ids[0]);
  }

  /** Drops ids that no longer exist in the sheet. */
  prune(sheet: Sheet): void {
    const keep = this.list.filter((id) => findTopic(sheet, id));
    if (keep.length !== this.list.length) this.commit(keep, this.anchorId && keep.includes(this.anchorId) ? this.anchorId : keep[keep.length - 1]);
  }
}
