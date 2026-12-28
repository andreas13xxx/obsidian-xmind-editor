import type { LayoutResult, MeasureFn } from '../layout/types';
import type { Sheet, Workbook } from '../model/types';

/**
 * CONTRACT for the render layer.
 *
 * Renders one sheet as SVG (topics as <g> with foreignObject-free SVG text, so export
 * to SVG/PNG is exact). Theme = file theme roles + per-topic style, with Obsidian CSS
 * variables as fallback (var(--background-primary), var(--text-normal), var(--interactive-accent)...).
 *
 * Each topic <g> carries data-topic-id; relationships data-rel-id; boundaries
 * data-boundary-id; summaries data-summary-id. Interaction finds targets by these.
 */
export interface RenderOptions {
  /** Read image bytes for "xap:resources/..." srcs. */
  resolveResource(path: string): Uint8Array | undefined;
  /** Used for embeds: no selection, no hover affordances. */
  readOnly: boolean;
  /** Obsidian theme ("theme-dark" on body) -> pick fallback palette. */
  dark: boolean;
}

export interface SheetRenderer {
  /** Measure function to feed into layout (uses an offscreen SVG text measurer). */
  readonly measure: MeasureFn;
  /** Full render into the given SVG root. */
  render(svg: SVGSVGElement, wb: Workbook, sheet: Sheet, layout: LayoutResult, options: RenderOptions): void;
  /** Visual state only, no relayout. */
  setSelection(svg: SVGSVGElement, topicIds: readonly string[]): void;
  dispose(): void;
}
