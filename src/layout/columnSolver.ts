import type { DesignIR, ModuleInstance, NetDecl, Side, SideDisplayMode } from '../ir/types';
import { buildDesignIndex } from '../ir/validate';
import {
  DEFAULT_VIRTUAL_HIER_COLOR,
  type CustomBusDef,
  type VirtualHierarchyDef,
} from '../state/viewState';
import { buildSidePinGroups, registerPinLookup, type ExpandedPinSpec } from './portExpander';
import { routeWiresAndTerminals } from './wireRouter';
import {
  DEFAULT_LAYOUT_CONFIG,
  type ColumnGuide,
  type LayoutConfig,
  type LayoutResult,
  type NodeLayout,
  type PinLayout,
  type Rect,
  type VirtualGroupLayout,
} from './types';

export interface ColumnOverrideEntry {
  col: number;
  order: number;
}

export interface LayoutViewInput {
  collapsedByPath: Record<string, boolean>;
  columnOverrides: Record<string, Record<string, ColumnOverrideEntry>>;
  sideModes: Record<string, Partial<Record<Side, SideDisplayMode>>>;
  expandedBusPaths: Record<string, true>;
  terminalizedNets: Record<string, true>;
  aliases: Record<string, string>;
  showParamWiring: boolean;
  virtualHierarchies?: VirtualHierarchyDef[];
  customBuses?: CustomBusDef[];
}

const FEEDBACK_NAME_RE = /(?:ready|ack|stall|fb|back|resp|bp_|clear)/i;

function estimateTextWidth(text: string, pxPerChar = 7.4): number {
  return text.length * pxPerChar;
}

function wrapTitle(title: string, maxTextWidth: number): string[] {
  const approxCharsPerLine = Math.max(10, Math.floor(maxTextWidth / 7.6));
  if (title.length <= approxCharsPerLine) return [title];

  const lines: string[] = [];
  let remaining = title;
  while (remaining.length > approxCharsPerLine) {
    // Prefer breaking at underscore, dot, or bracket boundary
    let breakIdx = -1;
    for (let i = approxCharsPerLine; i >= Math.floor(approxCharsPerLine * 0.45); i--) {
      const ch = remaining[i];
      if (ch === '_' || ch === '.' || ch === '[' || ch === '-' || ch === ' ') {
        breakIdx = i + 1;
        break;
      }
    }
    if (breakIdx === -1) breakIdx = approxCharsPerLine;
    lines.push(remaining.slice(0, breakIdx).trimEnd());
    remaining = remaining.slice(breakIdx).trimStart();
  }
  if (remaining.length > 0) lines.push(remaining);
  return lines.slice(0, 4);
}

interface SubtreeDraft {
  mod: ModuleInstance;
  displayName: string;
  wrappedTitle: string[];
  hasChildren: boolean;
  isCollapsed: boolean;
  sideGroups: ReturnType<typeof buildSidePinGroups>;
  width: number;
  height: number;
  /** Child placement relative to parent top-left (for expanded containers). */
  childDrafts: SubtreeDraft[];
  childOffsets: Map<string, { x: number; y: number }>;
  localColumnGuides: Array<Omit<ColumnGuide, 'containerPath'>>;
  childColumnCount: number;
  pinYOffsetLeft: number;
  pinYOffsetRight: number;
}

function computeSiblingEdges(
  container: ModuleInstance,
  allNets: NetDecl[]
): Array<{ from: string; to: string; isFeedback: boolean }> {
  const siblingPaths = new Set(container.children.map((c) => c.path));
  const edges: Array<{ from: string; to: string; isFeedback: boolean }> = [];
  const seen = new Set<string>();

  const belongsToSibling = (modulePath: string): string | null => {
    if (siblingPaths.has(modulePath)) return modulePath;
    for (const sp of siblingPaths) {
      if (modulePath.startsWith(`${sp}.`)) return sp;
    }
    return null;
  };

  for (const net of allNets) {
    if (net.kind === 'param') continue;
    if (net.isClockOrReset) continue;

    const drivers = new Set<string>();
    const sinks = new Set<string>();
    for (const ep of net.endpoints) {
      const sib = belongsToSibling(ep.modulePath);
      if (!sib) continue;
      if (ep.direction === 'output') drivers.add(sib);
      else if (ep.direction === 'input') sinks.add(sib);
    }

    const isFeedback = Boolean(net.isFeedbackHint) || FEEDBACK_NAME_RE.test(net.name);
    for (const d of drivers) {
      for (const s of sinks) {
        if (d === s) continue;
        const key = `${d}->${s}`;
        if (seen.has(key)) continue;
        seen.add(key);
        edges.push({ from: d, to: s, isFeedback });
      }
    }
  }
  return edges;
}

function assignColumns(
  container: ModuleInstance,
  childDrafts: SubtreeDraft[],
  allNets: NetDecl[],
  overrides: Record<string, ColumnOverrideEntry> | undefined
): { columns: Map<number, SubtreeDraft[]>; colCount: number } {
  const byPath = new Map(childDrafts.map((d) => [d.mod.path, d]));
  const rawColByPath = new Map<string, number>();
  const rawOrderByPath = new Map<string, number>();

  // 1. 2D Regular Grid Recognizer (prevents 8x8 systolic array from collapsing into a 15-col diamond!)
  const arrayChildren = childDrafts.filter((d) => d.mod.arrayCoords !== undefined);
  const allAreGrid = childDrafts.length > 0 && arrayChildren.length === childDrafts.length;

  if (allAreGrid) {
    const groups = new Set(arrayChildren.map((d) => d.mod.arrayCoords!.group));
    if (groups.size === 1) {
      for (const d of arrayChildren) {
        const coords = d.mod.arrayCoords!;
        rawColByPath.set(d.mod.path, coords.col);
        rawOrderByPath.set(d.mod.path, coords.row);
      }
    }
  }

  // 2. General Topological + Cycle-Breaking Column Assignment
  if (rawColByPath.size === 0 && childDrafts.length > 0) {
    const edges = computeSiblingEdges(container, allNets);
    const forwardAdj = new Map<string, string[]>();
    const inDeg = new Map<string, number>();

    for (const d of childDrafts) {
      forwardAdj.set(d.mod.path, []);
      inDeg.set(d.mod.path, 0);
    }

    // Ignore explicit feedback edges during topological DAG construction
    const candidateEdges = edges.filter((e) => !e.isFeedback);

    // DFS cycle-breaking to skip back-edges in arbitrary cyclic FSMs
    const WHITE = 0;
    const GRAY = 1;
    const BLACK = 2;
    const color = new Map<string, number>();
    for (const d of childDrafts) color.set(d.mod.path, WHITE);

    const adjTmp = new Map<string, string[]>();
    for (const d of childDrafts) adjTmp.set(d.mod.path, []);
    for (const e of candidateEdges) adjTmp.get(e.from)!.push(e.to);

    const dagEdges: Array<{ from: string; to: string }> = [];
    const dfs = (u: string) => {
      color.set(u, GRAY);
      for (const v of adjTmp.get(u) ?? []) {
        if (color.get(v) === GRAY) {
          // Back-edge: break cycle for column ordering
          continue;
        }
        dagEdges.push({ from: u, to: v });
        if (color.get(v) === WHITE) dfs(v);
      }
      color.set(u, BLACK);
    };
    for (const d of childDrafts) {
      if (color.get(d.mod.path) === WHITE) dfs(d.mod.path);
    }

    for (const e of dagEdges) {
      forwardAdj.get(e.from)!.push(e.to);
      inDeg.set(e.to, (inDeg.get(e.to) ?? 0) + 1);
    }

    // Kahn longest-path layering
    const colDist = new Map<string, number>();
    const queue: string[] = [];
    for (const d of childDrafts) {
      colDist.set(d.mod.path, 0);
      if ((inDeg.get(d.mod.path) ?? 0) === 0) queue.push(d.mod.path);
    }

    let processed = 0;
    while (queue.length > 0) {
      const u = queue.shift()!;
      processed++;
      const du = colDist.get(u) ?? 0;
      for (const v of forwardAdj.get(u) ?? []) {
        if ((colDist.get(v) ?? 0) < du + 1) {
          colDist.set(v, du + 1);
        }
        inDeg.set(v, (inDeg.get(v) ?? 1) - 1);
        if ((inDeg.get(v) ?? 0) === 0) queue.push(v);
      }
    }

    // Fallback safety if any node was skipped
    if (processed < childDrafts.length) {
      for (const d of childDrafts) {
        if (!colDist.has(d.mod.path)) colDist.set(d.mod.path, 0);
      }
    }

    childDrafts.forEach((d, idx) => {
      rawColByPath.set(d.mod.path, colDist.get(d.mod.path) ?? 0);
      rawOrderByPath.set(d.mod.path, idx);
    });

    // Barycenter crossing reduction pass across columns (left -> right)
    const maxCol = Math.max(0, ...Array.from(rawColByPath.values()));
    for (let c = 1; c <= maxCol; c++) {
      const colNodes = childDrafts.filter((d) => rawColByPath.get(d.mod.path) === c);
      if (colNodes.length <= 1) continue;
      colNodes.sort((a, b) => {
        const predsA = dagEdges.filter((e) => e.to === a.mod.path).map((e) => rawOrderByPath.get(e.from) ?? 0);
        const predsB = dagEdges.filter((e) => e.to === b.mod.path).map((e) => rawOrderByPath.get(e.from) ?? 0);
        const avgA = predsA.length ? predsA.reduce((x, y) => x + y, 0) / predsA.length : (rawOrderByPath.get(a.mod.path) ?? 0);
        const avgB = predsB.length ? predsB.reduce((x, y) => x + y, 0) / predsB.length : (rawOrderByPath.get(b.mod.path) ?? 0);
        return avgA - avgB;
      });
      colNodes.forEach((d, idx) => rawOrderByPath.set(d.mod.path, idx));
    }
  }

  // 3. Apply User Column Overrides (deterministic overlay)
  if (overrides) {
    for (const [childPath, ov] of Object.entries(overrides)) {
      if (!byPath.has(childPath)) continue;
      rawColByPath.set(childPath, ov.col);
      rawOrderByPath.set(childPath, ov.order);
    }
  }

  // 4. Normalize column indices to dense 0..K-1 while preserving relative ordering
  const distinctCols = Array.from(new Set(rawColByPath.values())).sort((a, b) => a - b);
  const colRemap = new Map<number, number>();
  distinctCols.forEach((c, idx) => colRemap.set(c, idx));

  const columns = new Map<number, SubtreeDraft[]>();
  for (const d of childDrafts) {
    const mappedCol = colRemap.get(rawColByPath.get(d.mod.path) ?? 0) ?? 0;
    if (!columns.has(mappedCol)) columns.set(mappedCol, []);
    columns.get(mappedCol)!.push(d);
  }

  for (const [, list] of columns) {
    list.sort((a, b) => {
      const oa = rawOrderByPath.get(a.mod.path) ?? 0;
      const ob = rawOrderByPath.get(b.mod.path) ?? 0;
      if (oa !== ob) return oa - ob;
      return a.mod.path.localeCompare(b.mod.path);
    });
  }

  return { columns, colCount: distinctCols.length };
}

function measureSubtree(
  mod: ModuleInstance,
  allNets: NetDecl[],
  view: LayoutViewInput,
  cfg: LayoutConfig
): SubtreeDraft {
  const displayName = view.aliases[mod.path] || mod.name;
  const hasChildren = mod.children.length > 0;
  const isCollapsed = hasChildren ? (view.collapsedByPath[mod.path] ?? false) : false;
  const sideGroups = buildSidePinGroups(
    mod,
    view.sideModes[mod.path],
    view.expandedBusPaths,
    view.showParamWiring
  );

  const leftCount = sideGroups.input.length;
  const rightCount = sideGroups.output.length;
  const paramCount = sideGroups.param.length;
  const inoutCount = sideGroups.inout.length;

  const maxTitleTextW = cfg.maxNodeWidth - 48;
  const wrappedTitle = wrapTitle(displayName, maxTitleTextW);
  const longestLineW = Math.max(
    estimateTextWidth(mod.moduleName, 6.4) + 32,
    ...wrappedTitle.map((l) => estimateTextWidth(l, 7.6) + 46)
  );

  const maxSideLabelW = (list: ExpandedPinSpec[]) =>
    list.reduce((mx, p) => Math.max(mx, estimateTextWidth(p.label, 6.3) + p.depth * 12 + (p.isBus ? 22 : 12)), 0);

  const leftLabelW = maxSideLabelW(sideGroups.input);
  const rightLabelW = maxSideLabelW(sideGroups.output);
  const bottomMinW = inoutCount > 0 ? Math.max(100, inoutCount * 58 + 20) : 0;
  const topParamMinW = paramCount > 0 ? Math.max(100, paramCount * 58 + 20) : 0;

  if (!hasChildren || isCollapsed) {
    const centerTitleW = Math.max(
      estimateTextWidth(mod.moduleName, 6.2),
      ...wrappedTitle.map((l) => estimateTextWidth(l, 7.2))
    );
    const hasExpandedBus =
      sideGroups.input.some((p) => p.depth > 0) || sideGroups.output.some((p) => p.depth > 0);
    const minLeafW = hasExpandedBus ? Math.max(cfg.minNodeWidth, 240) : cfg.minNodeWidth;
    const maxLeafW = hasExpandedBus ? Math.max(cfg.maxNodeWidth, 320) : cfg.maxNodeWidth;
    const desiredW = Math.max(
      minLeafW,
      Math.min(
        maxLeafW,
        Math.max(longestLineW, leftLabelW + rightLabelW + centerTitleW + 40, bottomMinW, topParamMinW)
      )
    );

    const titleBlockH = wrappedTitle.length * 16 + 18;
    const pinBlockH = Math.max(leftCount, rightCount) * cfg.pinPitch + 18;
    const topExtra = paramCount > 0 ? 18 : 10;
    const bottomExtra = inoutCount > 0 ? cfg.inoutStripHeight : 14;
    const height = Math.max(68, Math.max(titleBlockH + 22, pinBlockH) + topExtra + bottomExtra);
    const pinStartY = topExtra + Math.max(14, (height - topExtra - bottomExtra - Math.max(leftCount, rightCount) * cfg.pinPitch) / 2);

    return {
      mod,
      displayName,
      wrappedTitle,
      hasChildren,
      isCollapsed,
      sideGroups,
      width: Math.ceil(desiredW),
      height: Math.ceil(height),
      childDrafts: [],
      childOffsets: new Map(),
      localColumnGuides: [],
      childColumnCount: 0,
      pinYOffsetLeft: pinStartY,
      pinYOffsetRight: pinStartY,
    };
  }

  // Expanded container: measure all children first
  const childDrafts = mod.children.map((c) => measureSubtree(c, allNets, view, cfg));
  const { columns, colCount } = assignColumns(
    mod,
    childDrafts,
    allNets,
    view.columnOverrides[mod.path]
  );

  // Use tighter internal column spacing when inside a large regular grid (e.g. 8x8 systolic array)
  const isDenseGrid = childDrafts.length >= 16 && childDrafts.every((d) => d.mod.arrayCoords !== undefined);
  const colPadX = isDenseGrid ? 22 : cfg.colPadX;
  const rowGapY = isDenseGrid ? 22 : cfg.rowGapY;
  const minColW = isDenseGrid ? 154 : cfg.minColWidth;

  const colWidths: number[] = [];
  const colHeights: number[] = [];
  for (let c = 0; c < colCount; c++) {
    const colItems = columns.get(c) ?? [];
    const maxNodeW = colItems.reduce((mx, d) => Math.max(mx, d.width), 0);
    colWidths.push(Math.max(maxNodeW, minColW) + colPadX * 2);
    const stackH =
      colItems.reduce((sum, d) => sum + d.height, 0) +
      Math.max(0, colItems.length - 1) * rowGapY;
    colHeights.push(stackH);
  }

  const innerW = colWidths.reduce((s, w) => s + w, 0);
  const innerH = Math.max(120, ...colHeights);

  // Boundary pin labels take extra side padding inside container so inner wires don't hit labels
  const sidePinReserveLeft = leftCount > 0 ? Math.max(48, Math.min(115, leftLabelW + 24)) : cfg.containerPadX;
  const sidePinReserveRight = rightCount > 0 ? Math.max(48, Math.min(115, rightLabelW + 24)) : cfg.containerPadX;
  const padTop = cfg.containerPadTop + (paramCount > 0 ? 18 : 0);
  const padBottom = cfg.containerPadBottom + (inoutCount > 0 ? cfg.inoutStripHeight : 0);

  const width = Math.max(
    cfg.minNodeWidth + 80,
    longestLineW + 64,
    bottomMinW + 60,
    topParamMinW + 60,
    innerW + sidePinReserveLeft + sidePinReserveRight
  );
  const height = Math.max(
    innerH + padTop + padBottom,
    Math.max(leftCount, rightCount) * cfg.pinPitch + padTop + padBottom + 16
  );

  // Center columns vertically inside inner box and horizontally center each node in its column
  const childOffsets = new Map<string, { x: number; y: number }>();
  const localColumnGuides: Array<Omit<ColumnGuide, 'containerPath'>> = [];

  let cursorX = sidePinReserveLeft + (width - sidePinReserveLeft - sidePinReserveRight - innerW) / 2;
  const innerTopY = padTop;

  for (let c = 0; c < colCount; c++) {
    const colItems = columns.get(c) ?? [];
    const cw = colWidths[c];
    const ch = colHeights[c];
    let cursorY = innerTopY + (innerH - ch) / 2;

    const slots: ColumnGuide['slots'] = [];
    slots.push({ order: -0.5, y: cursorY - rowGapY / 2 });

    colItems.forEach((child, idx) => {
      const cx = cursorX + (cw - child.width) / 2;
      childOffsets.set(child.mod.path, { x: Math.round(cx), y: Math.round(cursorY) });
      slots.push({ order: idx, y: Math.round(cursorY + child.height / 2), modulePath: child.mod.path });
      if (idx < colItems.length - 1) {
        slots.push({ order: idx + 0.5, y: Math.round(cursorY + child.height + rowGapY / 2) });
      }
      cursorY += child.height + rowGapY;
    });
    slots.push({ order: colItems.length - 0.5, y: Math.round(cursorY - rowGapY / 2) });

    localColumnGuides.push({
      colIndex: c,
      x: Math.round(cursorX),
      y: Math.round(innerTopY),
      width: Math.round(cw),
      height: Math.round(innerH),
      slots,
    });

    cursorX += cw;
  }

  const pinStartY = padTop + Math.max(8, (innerH - Math.max(leftCount, rightCount) * cfg.pinPitch) / 2);

  return {
    mod,
    displayName,
    wrappedTitle,
    hasChildren,
    isCollapsed,
    sideGroups,
    width: Math.ceil(width),
    height: Math.ceil(height),
    childDrafts,
    childOffsets,
    localColumnGuides,
    childColumnCount: colCount,
    pinYOffsetLeft: pinStartY,
    pinYOffsetRight: pinStartY,
  };
}

function finalizeNode(
  draft: SubtreeDraft,
  x: number,
  y: number,
  parentPath: string | null,
  depth: number,
  cfg: LayoutConfig,
  nodes: NodeLayout[],
  nodeByPath: Map<string, NodeLayout>,
  columnGuides: ColumnGuide[]
): void {
  const rect: Rect = { x: Math.round(x), y: Math.round(y), width: draft.width, height: draft.height };
  const pins: PinLayout[] = [];
  const pinMap = new Map<string, PinLayout>();
  const compressedPinBySide: Partial<Record<Side, PinLayout>> = {};

  const pushSideVerticalPins = (specs: ExpandedPinSpec[], side: 'input' | 'output', startY: number) => {
    specs.forEach((spec, idx) => {
      const py = Math.round(rect.y + startY + idx * cfg.pinPitch + cfg.pinPitch / 2);
      const ax = side === 'input' ? rect.x : rect.x + rect.width;
      const hitW = Math.min(130, estimateTextWidth(spec.label, 6.4) + spec.depth * 12 + (spec.isBus ? 28 : 16));
      const hitX = side === 'input' ? rect.x - 6 : rect.x + rect.width - hitW + 6;
      const busToggleRect: Rect | undefined = spec.isBus
        ? {
            x: side === 'input' ? rect.x + 8 + spec.depth * 10 : rect.x + rect.width - 22 - spec.depth * 10,
            y: py - 7,
            width: 14,
            height: 14,
          }
        : undefined;

      const pin: PinLayout = {
        ...spec,
        anchor: { x: ax, y: py },
        hitRect: { x: hitX, y: py - 9, width: hitW, height: 18 },
        busToggleRect,
      };
      pins.push(pin);
      registerPinLookup(pin, pinMap, compressedPinBySide);
    });
  };

  pushSideVerticalPins(draft.sideGroups.input, 'input', draft.pinYOffsetLeft);
  pushSideVerticalPins(draft.sideGroups.output, 'output', draft.pinYOffsetRight);

  // Top param pins (only when param side is expanded or compressed)
  if (draft.sideGroups.param.length > 0) {
    const count = draft.sideGroups.param.length;
    const spacing = Math.min(92, (rect.width - 48) / Math.max(1, count));
    const startX = rect.x + rect.width / 2 - ((count - 1) * spacing) / 2;
    draft.sideGroups.param.forEach((spec, idx) => {
      const px = Math.round(startX + idx * spacing);
      const pin: PinLayout = {
        ...spec,
        anchor: { x: px, y: rect.y },
        hitRect: { x: px - 28, y: rect.y - 6, width: 56, height: 18 },
      };
      pins.push(pin);
      registerPinLookup(pin, pinMap, compressedPinBySide);
    });
  }

  // Bottom inout pins
  if (draft.sideGroups.inout.length > 0) {
    const count = draft.sideGroups.inout.length;
    const spacing = Math.min(110, (rect.width - 48) / Math.max(1, count));
    const startX = rect.x + rect.width / 2 - ((count - 1) * spacing) / 2;
    draft.sideGroups.inout.forEach((spec, idx) => {
      const px = Math.round(startX + idx * spacing);
      const pin: PinLayout = {
        ...spec,
        anchor: { x: px, y: rect.y + rect.height },
        hitRect: { x: px - 36, y: rect.y + rect.height - 16, width: 72, height: 22 },
      };
      pins.push(pin);
      registerPinLookup(pin, pinMap, compressedPinBySide);
    });
  }

  const collapseBtnRect: Rect | undefined = draft.hasChildren
    ? { x: rect.x + rect.width - 26, y: rect.y + 8, width: 18, height: 18 }
    : undefined;

  const paramCount = draft.mod.params.length;
  const overriddenParamCount = draft.mod.params.filter((p) => p.overridden).length;
  const paramPillRect: Rect | undefined =
    paramCount > 0 && draft.sideGroups.sideModes.param === 'hidden'
      ? {
          x: rect.x + (draft.hasChildren && !draft.isCollapsed ? 10 : Math.round((rect.width - 46) / 2)),
          y: rect.y - 10,
          width: overriddenParamCount > 0 ? 54 : 44,
          height: 18,
        }
      : undefined;

  const nodeLayout: NodeLayout = {
    path: draft.mod.path,
    parentPath,
    depth,
    name: draft.displayName,
    moduleName: draft.mod.moduleName,
    wrappedTitle: draft.wrappedTitle,
    hasChildren: draft.hasChildren,
    isCollapsed: draft.isCollapsed,
    isLeaf: !draft.hasChildren,
    isBlackbox: draft.mod.isBlackbox,
    rect,
    collapseBtnRect,
    paramPillRect,
    paramCount,
    overriddenParamCount,
    sideModes: draft.sideGroups.sideModes,
    pins,
    pinMap,
    compressedPinBySide,
    childColumnCount: draft.childColumnCount,
  };

  nodes.push(nodeLayout);
  nodeByPath.set(draft.mod.path, nodeLayout);

  if (draft.hasChildren && !draft.isCollapsed) {
    for (const lg of draft.localColumnGuides) {
      columnGuides.push({
        containerPath: draft.mod.path,
        colIndex: lg.colIndex,
        x: rect.x + lg.x,
        y: rect.y + lg.y,
        width: lg.width,
        height: lg.height,
        slots: lg.slots.map((s) => ({ ...s, y: rect.y + s.y })),
      });
    }
    for (const child of draft.childDrafts) {
      const off = draft.childOffsets.get(child.mod.path)!;
      finalizeNode(
        child,
        rect.x + off.x,
        rect.y + off.y,
        draft.mod.path,
        depth + 1,
        cfg,
        nodes,
        nodeByPath,
        columnGuides
      );
    }
  }
}

export function computeLayout(
  design: DesignIR,
  view: LayoutViewInput,
  config: Partial<LayoutConfig> = {}
): LayoutResult {
  const cfg: LayoutConfig = { ...DEFAULT_LAYOUT_CONFIG, ...config };
  const designIndex = buildDesignIndex(design);
  const rootDraft = measureSubtree(design.root, design.nets, view, cfg);

  const nodes: NodeLayout[] = [];
  const nodeByPath = new Map<string, NodeLayout>();
  const columnGuides: ColumnGuide[] = [];

  finalizeNode(rootDraft, 0, 0, null, 0, cfg, nodes, nodeByPath, columnGuides);

  const { wires, terminals } = routeWiresAndTerminals(
    design,
    designIndex,
    nodeByPath,
    view.terminalizedNets,
    view.expandedBusPaths,
    view.aliases,
    view.showParamWiring,
    view.customBuses ?? []
  );

  // Compute bounding frames for visible custom Virtual Hierarchies
  const virtualGroups: VirtualGroupLayout[] = [];
  for (const vh of view.virtualHierarchies ?? []) {
    const visibleRects = vh.memberPaths
      .map((mp) => nodeByPath.get(mp)?.rect)
      .filter((r): r is Rect => r !== undefined);
    if (visibleRects.length === 0) continue;
    let gx1 = Infinity;
    let gy1 = Infinity;
    let gx2 = -Infinity;
    let gy2 = -Infinity;
    for (const r of visibleRects) {
      gx1 = Math.min(gx1, r.x);
      gy1 = Math.min(gy1, r.y);
      gx2 = Math.max(gx2, r.x + r.width);
      gy2 = Math.max(gy2, r.y + r.height);
    }
    const padX = 14;
    const padTop = 26;
    const padBottom = 12;
    virtualGroups.push({
      id: vh.id,
      name: vh.name,
      memberPaths: vh.memberPaths,
      rect: {
        x: Math.round(gx1 - padX),
        y: Math.round(gy1 - padTop),
        width: Math.round(gx2 - gx1 + padX * 2),
        height: Math.round(gy2 - gy1 + padTop + padBottom),
      },
      color: vh.color ?? DEFAULT_VIRTUAL_HIER_COLOR,
      isFromRule: Boolean(vh.fromRuleId),
    });
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.rect.x - 36);
    minY = Math.min(minY, n.rect.y - 36);
    maxX = Math.max(maxX, n.rect.x + n.rect.width + 36);
    maxY = Math.max(maxY, n.rect.y + n.rect.height + 36);
  }
  for (const vg of virtualGroups) {
    minX = Math.min(minX, vg.rect.x - 18);
    minY = Math.min(minY, vg.rect.y - 18);
    maxX = Math.max(maxX, vg.rect.x + vg.rect.width + 18);
    maxY = Math.max(maxY, vg.rect.y + vg.rect.height + 18);
  }
  for (const w of wires) {
    for (const p of w.points) {
      minX = Math.min(minX, p.x - 20);
      minY = Math.min(minY, p.y - 20);
      maxX = Math.max(maxX, p.x + 20);
      maxY = Math.max(maxY, p.y + 20);
    }
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 800;
    maxY = 600;
  }

  return {
    nodes,
    nodeByPath,
    columnGuides,
    virtualGroups,
    wires,
    terminals,
    bounds: { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
  };
}
