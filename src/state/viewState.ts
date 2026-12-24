import type { DesignIndex, Side, SideDisplayMode } from '../ir/types';
import type { ColumnOverrideEntry } from '../layout/columnSolver';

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
 * Paths that no longer exist after RTL edits or parameter re-elaboration are cleanly
 * skipped and reported rather than failing the import.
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
  };

  return {
    ok: true,
    result: { nextState, matchedCount, skippedPaths },
  };
}

/**
 * Applies a constrained column move for one or more sibling modules inside `containerPath`.
 * Re-writes deterministic `order` indices so dragging preserves crisp column alignment.
 */
export function applyConstrainedMove(
  prevOverrides: Record<string, Record<string, ColumnOverrideEntry>>,
  containerPath: string,
  movingPaths: string[],
  targetCol: number,
  targetOrder: number,
  currentColumns: Array<{ colIndex: number; orderedModulePaths: string[] }>
): Record<string, Record<string, ColumnOverrideEntry>> {
  const movingSet = new Set(movingPaths);
  const nextContainer: Record<string, ColumnOverrideEntry> = {
    ...(prevOverrides[containerPath] ?? {}),
  };

  // Seed all current siblings with their current (col, order) so order stays deterministic
  for (const col of currentColumns) {
    col.orderedModulePaths.forEach((p, idx) => {
      nextContainer[p] = { col: col.colIndex, order: idx };
    });
  }

  // Extract ordered moving items
  const orderedMoving: string[] = [];
  for (const col of currentColumns) {
    for (const p of col.orderedModulePaths) {
      if (movingSet.has(p)) orderedMoving.push(p);
    }
  }
  if (orderedMoving.length === 0) return prevOverrides;

  // Build updated target column list
  const existingTarget = currentColumns
    .find((c) => c.colIndex === targetCol)
    ?.orderedModulePaths.filter((p) => !movingSet.has(p)) ?? [];

  const insertIdx = Math.max(
    0,
    Math.min(existingTarget.length, Math.round(targetOrder + 0.5))
  );
  const merged = [
    ...existingTarget.slice(0, insertIdx),
    ...orderedMoving,
    ...existingTarget.slice(insertIdx),
  ];

  merged.forEach((p, idx) => {
    nextContainer[p] = { col: targetCol, order: idx };
  });

  // Compact remaining columns' order indices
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
