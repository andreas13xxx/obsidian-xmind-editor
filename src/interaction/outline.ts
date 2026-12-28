import { createTopic } from '../model/index';
import type { Sheet, Topic } from '../model/index';

export interface OutlineNode {
  title: string;
  children: OutlineNode[];
}

const TAB_WIDTH = 4;

/**
 * Parses pasted text into a tree. Understands Markdown lists ("-", "*", "+", "1." / "1)", task boxes),
 * Markdown headings ("#" .. "######") and plain indented text (tabs or spaces). Headings rank above
 * all list items. Blank lines are skipped.
 */
export function parseOutline(text: string): OutlineNode[] {
  const roots: OutlineNode[] = [];
  const stack: { key: number; node: OutlineNode }[] = [];
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (!raw.trim()) continue;
    let key: number;
    let title: string;
    const heading = /^(#{1,6})\s+(.*)$/.exec(raw.trim());
    if (heading) {
      key = -1000 + heading[1]!.length;
      title = heading[2]!;
    } else {
      const lead = /^[ \t]*/.exec(raw)![0];
      key = 0;
      for (const ch of lead) key += ch === '\t' ? TAB_WIDTH - (key % TAB_WIDTH) : 1;
      title = raw
        .slice(lead.length)
        .replace(/^(?:[-*+]|\d+[.)])\s+/, '')
        .replace(/^\[[ xX]\]\s+/, '');
    }
    title = title.replace(/\s+#+\s*$/, '').trim();
    if (!title) continue;
    const node: OutlineNode = { title, children: [] };
    while (stack.length && stack[stack.length - 1]!.key >= key) stack.pop();
    const parent = stack[stack.length - 1]?.node;
    (parent ? parent.children : roots).push(node);
    stack.push({ key, node });
  }
  return roots;
}

export function outlineToTopics(nodes: readonly OutlineNode[]): Topic[] {
  return nodes.map((n) => {
    const t = createTopic(n.title);
    t.children.attached = outlineToTopics(n.children);
    return t;
  });
}

const oneLine = (s: string): string => s.replace(/\s*\n\s*/g, ' ').trim();

function listLines(topics: readonly Topic[], depth: number, bullet: string, indent: string, out: string[]): void {
  for (const t of topics) {
    out.push(`${indent.repeat(depth)}${bullet}${oneLine(t.title)}`);
    listLines(t.children.attached, depth + 1, bullet, indent, out);
  }
}

/** Plain-text outline (tab-indented, no bullets) for the clipboard. */
export function toPlainOutline(topics: readonly Topic[]): string {
  const out: string[] = [];
  listLines(topics, 0, '', '\t', out);
  return out.join('\n');
}

/** Markdown export: the root as heading, everything below as nested list. Floating topics follow as extra lists. */
export function toMarkdown(sheet: Sheet): string {
  const root = sheet.rootTopic;
  const out: string[] = [`# ${oneLine(root.title) || oneLine(sheet.title)}`, ''];
  listLines(root.children.attached, 0, '- ', '  ', out);
  for (const f of root.children.detached) {
    out.push('', `## ${oneLine(f.title)}`, '');
    listLines(f.children.attached, 0, '- ', '  ', out);
  }
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
}
