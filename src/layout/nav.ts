import type { LayoutResult, PlacedTopic, Side } from './types';

const opposite: Record<Side, Side> = { left: 'right', right: 'left', up: 'down', down: 'up' };

function center(p: PlacedTopic): { x: number; y: number } {
  return { x: p.rect.x + p.rect.width / 2, y: p.rect.y + p.rect.height / 2 };
}

/** Nearest topic whose center lies in `dir` from `from` (primary distance + 2x cross distance). */
function nearest(result: LayoutResult, from: PlacedTopic, dir: Side): string | undefined {
  const c = center(from);
  let best: string | undefined;
  let bestScore = Infinity;
  for (const [id, p] of result.topics) {
    if (p === from) continue;
    const q = center(p);
    const dx = q.x - c.x;
    const dy = q.y - c.y;
    const primary = dir === 'right' ? dx : dir === 'left' ? -dx : dir === 'down' ? dy : -dy;
    if (primary <= 0) continue;
    const cross = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
    const score = primary + 2 * cross;
    if (score < bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return best;
}

/** Visible attached children of a placed topic, in model order. */
function childrenOf(result: LayoutResult, p: PlacedTopic): PlacedTopic[] {
  const out: PlacedTopic[] = [];
  for (const t of p.topic.children.attached) {
    const c = result.topics.get(t.id);
    if (c) out.push(c);
  }
  return out;
}

/**
 * Keyboard navigation target (XMind behaviour): toward the children = first child, toward the parent =
 * parent, across = previous/next sibling, falling back to the nearest topic in that direction.
 * On the central topic the child on that side closest to its center is chosen.
 * shortcut: "toward the children" uses the topic's `side` (the direction from its parent), so a nested
 * structure that grows in another direction than its parent navigates by the parent's direction.
 */
export function neighbor(result: LayoutResult, topicId: string, direction: Side): string | undefined {
  const p = result.topics.get(topicId);
  if (!p) return undefined;

  if (p.role === 'central' || (!p.parentId && p.role !== 'floating')) {
    const c = center(p);
    let best: PlacedTopic | undefined;
    let bestD = Infinity;
    for (const k of childrenOf(result, p)) {
      if (k.side !== direction) continue;
      const q = center(k);
      const d = direction === 'left' || direction === 'right' ? Math.abs(q.y - c.y) : Math.abs(q.x - c.x);
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    return best ? best.topic.id : nearest(result, p, direction);
  }

  const fwd = p.side;
  if (direction === fwd) return childrenOf(result, p)[0]?.topic.id;
  if (direction === opposite[fwd]) return p.parentId;

  // across: sibling in reading order along the cross axis
  const horizontal = fwd === 'left' || fwd === 'right';
  const key = (q: PlacedTopic): number => (horizontal ? center(q).y : center(q).x);
  const parent = p.parentId ? result.topics.get(p.parentId) : undefined;
  const sibs = parent ? childrenOf(result, parent).filter((s) => s.side === p.side && s.role === p.role) : [];
  sibs.sort((a, b) => key(a) - key(b));
  const i = sibs.indexOf(p);
  const step = direction === 'up' || direction === 'left' ? -1 : 1;
  const sib = i >= 0 ? sibs[i + step] : undefined;
  return sib ? sib.topic.id : nearest(result, p, direction);
}
