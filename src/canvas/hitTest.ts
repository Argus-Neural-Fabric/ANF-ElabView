import type { LayoutResult, NodeLayout, PinLayout, Point, Rect, RoutedWire, TerminalBadge } from '../layout/types';

export type HitTarget =
  | { kind: 'collapse-btn'; node: NodeLayout }
  | { kind: 'bus-toggle'; node: NodeLayout; pin: PinLayout }
  | { kind: 'param-pill'; node: NodeLayout }
  | { kind: 'terminal'; terminal: TerminalBadge }
  | { kind: 'port'; node: NodeLayout; pin: PinLayout }
  | { kind: 'wire'; wire: RoutedWire }
  | { kind: 'module'; node: NodeLayout }
  | null;

function pointInRect(p: Point, r: Rect, pad = 0): boolean {
  return (
    p.x >= r.x - pad &&
    p.x <= r.x + r.width + pad &&
    p.y >= r.y - pad &&
    p.y <= r.y + r.height + pad
  );
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function hitTest(worldPt: Point, layout: LayoutResult, zoom: number): HitTarget {
  const tol = Math.max(3, 6 / Math.max(0.25, zoom));

  // Nodes sorted deepest-first so children take priority over ancestor containers
  const nodesDeepFirst = [...layout.nodes].sort((a, b) => b.depth - a.depth);

  // 1. Collapse buttons (highest priority)
  for (const node of nodesDeepFirst) {
    if (node.collapseBtnRect && pointInRect(worldPt, node.collapseBtnRect, 3)) {
      return { kind: 'collapse-btn', node };
    }
  }

  // 2. Bus expand/collapse chevrons
  for (const node of nodesDeepFirst) {
    for (const pin of node.pins) {
      if (pin.busToggleRect && pointInRect(worldPt, pin.busToggleRect, 3)) {
        return { kind: 'bus-toggle', node, pin };
      }
    }
  }

  // 3. Top parameter badge pills
  for (const node of nodesDeepFirst) {
    if (node.paramPillRect && pointInRect(worldPt, node.paramPillRect, 2)) {
      return { kind: 'param-pill', node };
    }
  }

  // 4. Virtual terminal badges
  for (const terminal of layout.terminals) {
    if (pointInRect(worldPt, terminal.rect, 2)) {
      return { kind: 'terminal', terminal };
    }
  }

  // 5. Port pins (clicking a Bus pin selects/toggles cleanly)
  for (const node of nodesDeepFirst) {
    for (const pin of node.pins) {
      if (pin.isBus && pointInRect(worldPt, pin.hitRect, 1)) {
        return { kind: 'port', node, pin };
      }
    }
  }

  // 6. Wires (tested before container bodies so wires inside an expanded container are easy to pick!)
  let bestWire: RoutedWire | null = null;
  let bestDist = tol;
  for (const wire of layout.wires) {
    for (let i = 0; i < wire.points.length - 1; i++) {
      const d = distToSegment(worldPt, wire.points[i], wire.points[i + 1]);
      if (d <= bestDist) {
        bestDist = d;
        bestWire = wire;
      }
    }
  }
  if (bestWire) {
    return { kind: 'wire', wire: bestWire };
  }

  // 7. Module bodies (deepest first)
  for (const node of nodesDeepFirst) {
    if (pointInRect(worldPt, node.rect, 0)) {
      return { kind: 'module', node };
    }
  }

  return null;
}

export interface DropTarget {
  containerPath: string;
  targetCol: number;
  targetOrder: number;
  guideRect: Rect;
  insertY: number;
}

/**
 * Resolves the nearest constrained column drop slot while dragging one or more sibling modules.
 */
export function resolveColumnDropTarget(
  worldPt: Point,
  containerPath: string,
  layout: LayoutResult
): DropTarget | null {
  const guides = layout.columnGuides.filter((g) => g.containerPath === containerPath);
  if (guides.length === 0) return null;

  // Choose closest column horizontally (allow creating a new column at far left/right)
  let bestGuide = guides[0];
  let bestDx = Infinity;
  for (const g of guides) {
    const cx = g.x + g.width / 2;
    const dx = Math.abs(worldPt.x - cx);
    if (dx < bestDx) {
      bestDx = dx;
      bestGuide = g;
    }
  }

  // Check if dragged past leftmost or rightmost column edges
  const firstGuide = guides[0];
  const lastGuide = guides[guides.length - 1];
  if (worldPt.x < firstGuide.x - 18) {
    return {
      containerPath,
      targetCol: -1,
      targetOrder: 0,
      guideRect: { x: firstGuide.x - 24, y: firstGuide.y, width: 16, height: firstGuide.height },
      insertY: firstGuide.y + firstGuide.height / 2,
    };
  }
  if (worldPt.x > lastGuide.x + lastGuide.width + 18) {
    return {
      containerPath,
      targetCol: lastGuide.colIndex + 1,
      targetOrder: 0,
      guideRect: {
        x: lastGuide.x + lastGuide.width + 8,
        y: lastGuide.y,
        width: 16,
        height: lastGuide.height,
      },
      insertY: lastGuide.y + lastGuide.height / 2,
    };
  }

  // Pick nearest insertion slot Y inside bestGuide (half-integer slots sit between nodes)
  const insertSlots = bestGuide.slots.filter((s) => Math.abs((s.order * 2) % 2) === 1);
  const candidates = insertSlots.length > 0 ? insertSlots : bestGuide.slots;
  let bestSlot = candidates[0];
  let bestDy = Infinity;
  for (const s of candidates) {
    const dy = Math.abs(worldPt.y - s.y);
    if (dy < bestDy) {
      bestDy = dy;
      bestSlot = s;
    }
  }

  return {
    containerPath,
    targetCol: bestGuide.colIndex,
    targetOrder: bestSlot.order,
    guideRect: { x: bestGuide.x, y: bestGuide.y, width: bestGuide.width, height: bestGuide.height },
    insertY: bestSlot.y,
  };
}
