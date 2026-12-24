import type { DesignIndex, Side, SideDisplayMode } from '../ir/types';
import type { ColumnOverrideEntry } from '../layout/columnSolver';

export interface VirtualHierarchyDef {
  id: string;
  name: string;
  memberPaths: string[];
  color?: string;
  fromRuleId?: string;
}

export interface CustomBusDef {
  id: string;
  name: string;
  /** Leaf `netPath` entries OR nested bus references formatted as `"bus:<childBusId>"`. */
  memberIds: string[];
  color?: string;
  collapsed: boolean;
  fromRuleId?: string;
}

export interface AbstractionRule {
  id: string;
  kind: 'bus' | 'hierarchy';
  targetName: string;
  expression: string;
  enabled: boolean;
  color?: string;
}

export interface SignalSetDef {
  id: string;
  name: string;
  netPaths: string[];
  color?: string;
}

export const BUS_REF_PREFIX = 'bus:';

export const DEFAULT_VIRTUAL_HIER_COLOR = '#a78bfa';
export const DEFAULT_CUSTOM_BUS_COLOR = '#22d3ee';
export const DEFAULT_SIGNAL_SET_COLOR = '#f472b6';

export interface ViewState {
  /** Independent collapse state per module hierarchical path. Collapsing parent NEVER modifies children. */
  collapsedByPath: Record<string, boolean>;
  /** User column overrides keyed by container path -> child path -> { col, order }. */
  columnOverrides: Record<string, Record<string, ColumnOverrideEntry>>;
  /** Per-module, per-side display mode ('expanded' | 'compressed' | 'hidden'). */
  sideModes: Record<string, Partial<Record<Side, SideDisplayMode>>>;
  /** Expanded composite Bus port keys (`modulePath::portName[::fieldPath]`). */
  expandedBusPaths: Record<string, true>;
  /** Nets rendered as matched virtual terminals instead of physical wires. */
  terminalizedNets: Record<string, true>;
  /** Display aliases keyed by module path or net path. */
  aliases: Record<string, string>;
  /** Custom accent colors keyed by module path or net path. */
  customColors: Record<string, string>;
  /** Toggle top-edge physical parameter pins & parameter inheritance wires. */
  showParamWiring: boolean;
  /** Configurable external IDE URI template for Jump to Source. */
  ideUriTemplate: string;
  /** Local workspace root path substituted into `{root}` in the IDE URI template. */
  workspaceRootPath: string;
  /** v0.2: User-defined custom virtual hierarchies (path-anchored). */
  virtualHierarchies: VirtualHierarchyDef[];
  /** v0.2: User-defined nested custom buses (path-anchored). */
  customBuses: CustomBusDef[];
  /** v0.2: Declarative rules producing virtual hierarchies or buses dynamically. */
  rules: AbstractionRule[];
  /** v0.2: Signal sets for global cross-hierarchy highlighting of wires & terminals. */
  signalSets: SignalSetDef[];
}

export interface SnapshotV1 {
  schemaVersion: '1.0';
  kind: 'anf-elabview-snapshot';
  designName: string;
  topPath: string;
  exportedAt: string;
  state: ViewState;
}

export interface SnapshotImportResult {
  nextState: ViewState;
  matchedCount: number;
  skippedPaths: string[];
}

export const CUSTOM_COLOR_PALETTE = [
  '#38bdf8', // sky
  '#34d399', // emerald
  '#f59e0b', // amber
  '#a78bfa', // violet
  '#f472b6', // pink
  '#fb7185', // rose
  '#22d3ee', // cyan
  '#facc15', // yellow
];

export function makeBusRef(busId: string): string {
  return `${BUS_REF_PREFIX}${busId}`;
}

export function isBusRef(memberId: string): boolean {
  return memberId.startsWith(BUS_REF_PREFIX);
}

export function parseBusRef(memberId: string): string {
  return memberId.slice(BUS_REF_PREFIX.length);
}

/**
 * Recursively resolves all leaf `netPath` entries belonging to a CustomBusDef,
 * safely guarding against accidental Bus-in-Bus reference cycles.
 */
export function resolveCustomBusLeafNets(
  busId: string,
  allBuses: CustomBusDef[],
  visited: Set<string> = new Set()
): string[] {
  if (visited.has(busId)) return [];
  visited.add(busId);
  const bus = allBuses.find((b) => b.id === busId);
  if (!bus) return [];

  const out: string[] = [];
  const seen = new Set<string>();
  for (const member of bus.memberIds) {
    if (isBusRef(member)) {
      const nestedId = parseBusRef(member);
      for (const leaf of resolveCustomBusLeafNets(nestedId, allBuses, visited)) {
        if (!seen.has(leaf)) {
          seen.add(leaf);
          out.push(leaf);
        }
      }
    } else if (!seen.has(member)) {
      seen.add(member);
      out.push(member);
    }
  }
  return out;
}

/**
 * Checks whether nesting `childBusId` inside `parentBusId` would introduce a cycle.
 */
export function wouldCreateBusCycle(
  parentBusId: string,
  childBusId: string,
  allBuses: CustomBusDef[]
): boolean {
  if (parentBusId === childBusId) return true;
  const visited = new Set<string>();
  const stack = [childBusId];
  while (stack.length > 0) {
    const curr = stack.pop()!;
    if (curr === parentBusId) return true;
    if (visited.has(curr)) continue;
    visited.add(curr);
    const bus = allBuses.find((b) => b.id === curr);
    if (!bus) continue;
    for (const m of bus.memberIds) {
      if (isBusRef(m)) stack.push(parseBusRef(m));
    }
  }
  return false;
}

export function createInitialViewState(defaultTerminalizedNets: string[] = []): ViewState {
  const terminalizedNets: Record<string, true> = {};
  for (const netPath of defaultTerminalizedNets) {
    terminalizedNets[netPath] = true;
  }
  return {
    collapsedByPath: {},
    columnOverrides: {},
    sideModes: {},
    expandedBusPaths: {},
    terminalizedNets,
    aliases: {},
    customColors: {},
    showParamWiring: false,
    ideUriTemplate: 'vscode://file/{root}/{file}:{line}:{col}',
    workspaceRootPath: '',
    virtualHierarchies: [],
    customBuses: [],
    rules: [],
    signalSets: [],
  };
}

export function exportSnapshot(
  viewState: ViewState,
  designName: string,
  topPath: string
): SnapshotV1 {
  return {
    schemaVersion: '1.0',
    kind: 'anf-elabview-snapshot',
    designName,
    topPath,
    exportedAt: new Date().toISOString(),
    state: structuredClone(viewState),
  };
}

/**
 * Restores a path-anchored ViewState snapshot against the current DesignIndex.
 * Backward-compatible with v0.1 snapshots (missing v0.2 arrays default to `[]`).
 */
export function importSnapshot(
  raw: unknown,
  designIndex: DesignIndex,
  baseState: ViewState
): { ok: true; result: SnapshotImportResult } | { ok: false; error: string } {
  if (typeof raw !== 'object' || raw === null) {
    return { ok: false, error: 'Snapshot must be a JSON object' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.kind !== 'anf-elabview-snapshot' || obj.schemaVersion !== '1.0') {
    return { ok: false, error: 'Unsupported snapshot format or schemaVersion (expected 1.0)' };
  }
  if (typeof obj.state !== 'object' || obj.state === null) {
    return { ok: false, error: 'Snapshot is missing state payload' };
  }

  const s = obj.state as Partial<ViewState>;
  let matchedCount = 0;
  const skippedPaths: string[] = [];

  const collapsedByPath: Record<string, boolean> = {};
  if (s.collapsedByPath && typeof s.collapsedByPath === 'object') {
    for (const [path, val] of Object.entries(s.collapsedByPath)) {
      if (designIndex.moduleByPath.has(path)) {
        collapsedByPath[path] = Boolean(val);
        matchedCount++;
      } else {
        skippedPaths.push(`module:${path}`);
      }
    }
  }

  const columnOverrides: Record<string, Record<string, ColumnOverrideEntry>> = {};
  if (s.columnOverrides && typeof s.columnOverrides === 'object') {
    for (const [containerPath, childMap] of Object.entries(s.columnOverrides)) {
      if (!designIndex.moduleByPath.has(containerPath)) {
        skippedPaths.push(`columnContainer:${containerPath}`);
        continue;
      }
      if (!childMap || typeof childMap !== 'object') continue;
      const kept: Record<string, ColumnOverrideEntry> = {};
      for (const [childPath, entry] of Object.entries(childMap)) {
        if (
          designIndex.moduleByPath.has(childPath) &&
          typeof entry?.col === 'number' &&
          typeof entry?.order === 'number'
        ) {
          kept[childPath] = { col: entry.col, order: entry.order };
          matchedCount++;
        } else {
          skippedPaths.push(`columnItem:${childPath}`);
        }
      }
      if (Object.keys(kept).length > 0) columnOverrides[containerPath] = kept;
    }
  }

  const sideModes: Record<string, Partial<Record<Side, SideDisplayMode>>> = {};
  if (s.sideModes && typeof s.sideModes === 'object') {
    for (const [path, modes] of Object.entries(s.sideModes)) {
      if (!designIndex.moduleByPath.has(path)) {
        skippedPaths.push(`sideMode:${path}`);
        continue;
      }
      if (modes && typeof modes === 'object') {
        sideModes[path] = { ...modes };
        matchedCount++;
      }
    }
  }

  const expandedBusPaths: Record<string, true> = {};
  if (s.expandedBusPaths && typeof s.expandedBusPaths === 'object') {
    for (const [busKey, flag] of Object.entries(s.expandedBusPaths)) {
      if (!flag) continue;
      if (designIndex.busPortByKey.has(busKey)) {
        expandedBusPaths[busKey] = true;
        matchedCount++;
      } else {
        skippedPaths.push(`bus:${busKey}`);
      }
    }
  }

  const terminalizedNets: Record<string, true> = {};
  if (s.terminalizedNets && typeof s.terminalizedNets === 'object') {
    for (const [netPath, flag] of Object.entries(s.terminalizedNets)) {
      if (!flag) continue;
      if (designIndex.allNetByPath.has(netPath)) {
        terminalizedNets[netPath] = true;
        matchedCount++;
      } else {
        skippedPaths.push(`net:${netPath}`);
      }
    }
  }

  const aliases: Record<string, string> = {};
  if (s.aliases && typeof s.aliases === 'object') {
    for (const [path, alias] of Object.entries(s.aliases)) {
      if (typeof alias !== 'string' || !alias.trim()) continue;
      if (designIndex.moduleByPath.has(path) || designIndex.allNetByPath.has(path)) {
        aliases[path] = alias.trim();
        matchedCount++;
      } else {
        skippedPaths.push(`alias:${path}`);
      }
    }
  }

  const customColors: Record<string, string> = {};
  if (s.customColors && typeof s.customColors === 'object') {
    for (const [path, color] of Object.entries(s.customColors)) {
      if (typeof color !== 'string' || !color.trim()) continue;
      if (designIndex.moduleByPath.has(path) || designIndex.allNetByPath.has(path)) {
        customColors[path] = color.trim();
        matchedCount++;
      } else {
        skippedPaths.push(`color:${path}`);
      }
    }
  }

  // v0.2 Virtual Hierarchies (prune stale module paths)
  const virtualHierarchies: VirtualHierarchyDef[] = [];
  if (Array.isArray(s.virtualHierarchies)) {
    for (const vh of s.virtualHierarchies) {
      if (!vh || typeof vh.id !== 'string' || typeof vh.name !== 'string' || !Array.isArray(vh.memberPaths)) {
        continue;
      }
      const validMembers: string[] = [];
      for (const mp of vh.memberPaths) {
        if (designIndex.moduleByPath.has(mp)) {
          validMembers.push(mp);
          matchedCount++;
        } else {
          skippedPaths.push(`vhMember:${mp}`);
        }
      }
      if (validMembers.length > 0) {
        virtualHierarchies.push({
          id: vh.id,
          name: vh.name,
          memberPaths: validMembers,
          color: vh.color,
        });
      }
    }
  }

  // v0.2 Custom Nested Buses (prune stale net paths while retaining valid nested bus refs)
  const customBuses: CustomBusDef[] = [];
  if (Array.isArray(s.customBuses)) {
    const validBusIds = new Set(
      s.customBuses.filter((b) => b && typeof b.id === 'string').map((b) => b.id)
    );
    for (const bus of s.customBuses) {
      if (!bus || typeof bus.id !== 'string' || typeof bus.name !== 'string' || !Array.isArray(bus.memberIds)) {
        continue;
      }
      const validMembers: string[] = [];
      for (const m of bus.memberIds) {
        if (typeof m !== 'string') continue;
        if (isBusRef(m)) {
          const cid = parseBusRef(m);
          if (validBusIds.has(cid)) {
            validMembers.push(m);
            matchedCount++;
          } else {
            skippedPaths.push(`busMemberRef:${cid}`);
          }
        } else if (designIndex.allNetByPath.has(m)) {
          validMembers.push(m);
          matchedCount++;
        } else {
          skippedPaths.push(`busMember:${m}`);
        }
      }
      if (validMembers.length > 0) {
        customBuses.push({
          id: bus.id,
          name: bus.name,
          memberIds: validMembers,
          color: bus.color,
          collapsed: Boolean(bus.collapsed),
        });
      }
    }
  }

  // v0.2 Declarative Rules
  const rules: AbstractionRule[] = Array.isArray(s.rules)
    ? s.rules.filter(
        (r): r is AbstractionRule =>
          Boolean(r) &&
          typeof r.id === 'string' &&
          (r.kind === 'bus' || r.kind === 'hierarchy') &&
          typeof r.targetName === 'string' &&
          typeof r.expression === 'string'
      )
    : [];
  matchedCount += rules.length;

  // v0.2 Signal Sets
  const signalSets: SignalSetDef[] = [];
  if (Array.isArray(s.signalSets)) {
    for (const ss of s.signalSets) {
      if (!ss || typeof ss.id !== 'string' || typeof ss.name !== 'string' || !Array.isArray(ss.netPaths)) {
        continue;
      }
      const validNets: string[] = [];
      for (const np of ss.netPaths) {
        if (designIndex.allNetByPath.has(np)) {
          validNets.push(np);
          matchedCount++;
        } else {
          skippedPaths.push(`signalSetNet:${np}`);
        }
      }
      if (validNets.length > 0) {
        signalSets.push({
          id: ss.id,
          name: ss.name,
          netPaths: validNets,
          color: ss.color,
        });
      }
    }
  }

  const nextState: ViewState = {
    collapsedByPath,
    columnOverrides,
    sideModes,
    expandedBusPaths,
    terminalizedNets,
    aliases,
    customColors,
    showParamWiring: typeof s.showParamWiring === 'boolean' ? s.showParamWiring : baseState.showParamWiring,
    ideUriTemplate:
      typeof s.ideUriTemplate === 'string' && s.ideUriTemplate.trim()
        ? s.ideUriTemplate
        : baseState.ideUriTemplate,
    workspaceRootPath:
      typeof s.workspaceRootPath === 'string' ? s.workspaceRootPath : baseState.workspaceRootPath,
    virtualHierarchies,
    customBuses,
    rules,
    signalSets,
  };

  return {
    ok: true,
    result: { nextState, matchedCount, skippedPaths },
  };
}

/**
 * Applies a constrained column move for one or more sibling modules inside `containerPath`.
 * - Single-column selection: inserts moving items cleanly at `(targetCol, targetOrder)`.
 * - Multi-column selection (e.g. a 2x2 PE block): translates each selected module by
 *   `(deltaCol, deltaOrder)` relative to `anchorPath` so the block's relative grid shape is preserved.
 */
export function applyConstrainedMove(
  prevOverrides: Record<string, Record<string, ColumnOverrideEntry>>,
  containerPath: string,
  movingPaths: string[],
  targetCol: number,
  targetOrder: number,
  currentColumns: Array<{ colIndex: number; orderedModulePaths: string[] }>,
  anchorPath?: string
): Record<string, Record<string, ColumnOverrideEntry>> {
  const movingSet = new Set(movingPaths);
  const nextContainer: Record<string, ColumnOverrideEntry> = {
    ...(prevOverrides[containerPath] ?? {}),
  };

  const posByPath = new Map<string, { col: number; order: number }>();
  for (const col of currentColumns) {
    col.orderedModulePaths.forEach((p, idx) => {
      nextContainer[p] = { col: col.colIndex, order: idx };
      posByPath.set(p, { col: col.colIndex, order: idx });
    });
  }

  const orderedMoving: string[] = [];
  const movingCols = new Set<number>();
  for (const col of currentColumns) {
    for (const p of col.orderedModulePaths) {
      if (movingSet.has(p)) {
        orderedMoving.push(p);
        movingCols.add(col.colIndex);
      }
    }
  }
  if (orderedMoving.length === 0) return prevOverrides;

  // Block-preserving 2D translation when selection spans 2+ distinct columns
  if (movingCols.size >= 2) {
    const anchor = (anchorPath ? posByPath.get(anchorPath) : undefined) ?? posByPath.get(orderedMoving[0]);
    if (!anchor) return prevOverrides;
    const snappedTargetOrder = Math.max(0, Math.round(targetOrder + 0.5));
    const deltaCol = targetCol - anchor.col;
    const deltaOrder = snappedTargetOrder - anchor.order;

    // Group remaining static nodes per column
    const buckets = new Map<number, Array<{ path: string; sortKey: number }>>();
    const pushBucket = (c: number, path: string, sortKey: number) => {
      const list = buckets.get(c);
      if (list) list.push({ path, sortKey });
      else buckets.set(c, [{ path, sortKey }]);
    };

    for (const col of currentColumns) {
      col.orderedModulePaths.forEach((p, idx) => {
        if (movingSet.has(p)) return;
        pushBucket(col.colIndex, p, idx);
      });
    }
    for (const p of orderedMoving) {
      const orig = posByPath.get(p)!;
      // Place translated items slightly ahead of static ties (-0.01) for crisp insertion
      pushBucket(orig.col + deltaCol, p, orig.order + deltaOrder - 0.01);
    }

    for (const [colIdx, list] of buckets) {
      list.sort((a, b) => a.sortKey - b.sortKey);
      list.forEach((item, idx) => {
        nextContainer[item.path] = { col: colIdx, order: idx };
      });
    }

    return {
      ...prevOverrides,
      [containerPath]: nextContainer,
    };
  }

  // Single-column selection: classic insert into target column
  const existingTarget =
    currentColumns
      .find((c) => c.colIndex === targetCol)
      ?.orderedModulePaths.filter((p) => !movingSet.has(p)) ?? [];

  const insertIdx = Math.max(0, Math.min(existingTarget.length, Math.round(targetOrder + 0.5)));
  const merged = [
    ...existingTarget.slice(0, insertIdx),
    ...orderedMoving,
    ...existingTarget.slice(insertIdx),
  ];

  merged.forEach((p, idx) => {
    nextContainer[p] = { col: targetCol, order: idx };
  });

  for (const col of currentColumns) {
    if (col.colIndex === targetCol) continue;
    const remaining = col.orderedModulePaths.filter((p) => !movingSet.has(p));
    remaining.forEach((p, idx) => {
      nextContainer[p] = { col: col.colIndex, order: idx };
    });
  }

  return {
    ...prevOverrides,
    [containerPath]: nextContainer,
  };
}
