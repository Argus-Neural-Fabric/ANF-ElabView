import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useReducer,
  type ReactNode,
} from 'react';
import type { DesignIR, DesignIndex, Side, SideDisplayMode } from '../ir/types';
import { buildDesignIndex } from '../ir/validate';
import { DEMO_REGISTRY, getDemoById, reElaborateDemo } from '../demos';
import type { ColumnOverrideEntry } from '../layout/columnSolver';
import {
  applyConstrainedMove,
  createInitialViewState,
  importSnapshot,
  type SnapshotImportResult,
  type ViewState,
} from './viewState';
import type { SelectionState } from './contextMenuActions';

export type ThemeMode = 'dark' | 'light';

export interface HighlightState {
  modules: Set<string>;
  nets: Set<string>;
  label: string | null;
}

export interface HoverState {
  kind: 'module' | 'wire' | 'terminal' | 'port' | 'collapse-btn' | 'bus-toggle' | 'param-pill' | null;
  modulePath?: string;
  netPath?: string;
  pinId?: string;
}

export interface SourceDrawerState {
  open: boolean;
  file: string | null;
  line: number;
  modulePath: string | null;
}

export interface PerfWarningState {
  open: boolean;
  targetPath: string;
  descendantCount: number;
}

export interface ContextMenuState {
  open: boolean;
  x: number;
  y: number;
}

export interface AppState {
  activeDemoId: string | null;
  design: DesignIR;
  viewState: ViewState;
  selection: SelectionState;
  highlight: HighlightState;
  hover: HoverState;
  sourceDrawer: SourceDrawerState;
  perfWarning: PerfWarningState;
  contextMenu: ContextMenuState;
  theme: ThemeMode;
  toast: { id: number; text: string; tone: 'info' | 'success' | 'warn' } | null;
  /** Incrementing trigger telling CanvasViewport to fit view to bounds. */
  fitRequestId: number;
  /** Optional world-space focus target requested by Hierarchy sidebar. */
  focusModuleRequest: { path: string; id: number } | null;
  /** Modal prompt for setting alias or color from context menu. */
  metaPrompt: { kind: 'alias' | 'color'; targets: SelectionState } | null;
}

type Action =
  | { type: 'LOAD_DEMO'; demoId: string }
  | { type: 'LOAD_DESIGN'; design: DesignIR; demoId: string | null; keepViewState?: boolean }
  | { type: 'RE_ELABORATE'; overrides: Record<string, number | string> }
  | { type: 'TOGGLE_COLLAPSE'; path: string }
  | { type: 'SET_COLLAPSED'; paths: string[]; collapsed: boolean }
  | { type: 'EXPAND_ALL_CONFIRMED'; rootPath: string; index: DesignIndex }
  | { type: 'COLLAPSE_ALL_DESCENDANTS'; rootPath: string; index: DesignIndex }
  | { type: 'SET_SIDE_MODE'; paths: string[]; side: Side; mode: SideDisplayMode }
  | { type: 'TOGGLE_BUS'; busKey: string }
  | { type: 'TOGGLE_TERMINAL'; netPaths: string[]; force?: boolean }
  | { type: 'SET_TERMINAL_BULK'; netPaths: string[]; enabled: boolean }
  | { type: 'TOGGLE_PARAM_WIRING' }
  | { type: 'SET_ALIAS'; modules: string[]; nets: string[]; alias: string }
  | { type: 'SET_COLOR'; modules: string[]; nets: string[]; color: string | null }
  | { type: 'SET_IDE_CONFIG'; uriTemplate: string; workspaceRoot: string }
  | {
      type: 'MOVE_MODULES';
      containerPath: string;
      movingPaths: string[];
      targetCol: number;
      targetOrder: number;
      currentColumns: Array<{ colIndex: number; orderedModulePaths: string[] }>;
    }
  | { type: 'RESET_COLUMN'; containerPath: string; modulePaths: string[] }
  | { type: 'SELECT_MODULE'; path: string; additive: boolean }
  | { type: 'SELECT_NET'; path: string; additive: boolean }
  | { type: 'SET_SELECTION'; selection: SelectionState }
  | { type: 'CLEAR_SELECTION' }
  | { type: 'SET_HIGHLIGHT'; modules: Iterable<string>; nets: Iterable<string>; label: string | null }
  | { type: 'CLEAR_HIGHLIGHT' }
  | { type: 'SET_HOVER'; hover: HoverState }
  | { type: 'OPEN_SOURCE'; file: string; line: number; modulePath: string | null }
  | { type: 'CLOSE_SOURCE' }
  | { type: 'SET_PERF_WARNING'; state: PerfWarningState }
  | { type: 'OPEN_CONTEXT_MENU'; x: number; y: number }
  | { type: 'CLOSE_CONTEXT_MENU' }
  | { type: 'OPEN_META_PROMPT'; kind: 'alias' | 'color'; targets: SelectionState }
  | { type: 'CLOSE_META_PROMPT' }
  | { type: 'TOGGLE_THEME' }
  | { type: 'SHOW_TOAST'; text: string; tone?: 'info' | 'success' | 'warn' }
  | { type: 'CLEAR_TOAST' }
  | { type: 'REQUEST_FIT' }
  | { type: 'REQUEST_FOCUS_MODULE'; path: string }
  | { type: 'APPLY_SNAPSHOT'; nextState: ViewState; summary: SnapshotImportResult };

const emptyHighlight = (): HighlightState => ({
  modules: new Set<string>(),
  nets: new Set<string>(),
  label: null,
});

function createInitialState(): AppState {
  const defaultDemo = DEMO_REGISTRY[0];
  const design = defaultDemo.elaborate();
  return {
    activeDemoId: defaultDemo.id,
    design,
    viewState: createInitialViewState(defaultDemo.defaultTerminalizedNets),
    selection: { modules: [], nets: [] },
    highlight: emptyHighlight(),
    hover: { kind: null },
    sourceDrawer: { open: false, file: null, line: 1, modulePath: null },
    perfWarning: { open: false, targetPath: '', descendantCount: 0 },
    contextMenu: { open: false, x: 0, y: 0 },
    theme: 'dark',
    toast: null,
    fitRequestId: 1,
    focusModuleRequest: null,
    metaPrompt: null,
  };
}

let toastSeq = 1;
let focusSeq = 1;

function collectDescendants(rootPath: string, index: DesignIndex): string[] {
  const mod = index.moduleByPath.get(rootPath);
  if (!mod) return [];
  const result: string[] = [];
  const walk = (m: typeof mod) => {
    if (m.children.length > 0) result.push(m.path);
    for (const c of m.children) walk(c);
  };
  walk(mod);
  return result;
}

function appReducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'LOAD_DEMO': {
      const spec = getDemoById(action.demoId);
      if (!spec) return state;
      const design = spec.elaborate();
      return {
        ...state,
        activeDemoId: spec.id,
        design,
        viewState: createInitialViewState(spec.defaultTerminalizedNets),
        selection: { modules: [], nets: [] },
        highlight: emptyHighlight(),
        hover: { kind: null },
        sourceDrawer: { open: false, file: null, line: 1, modulePath: null },
        contextMenu: { open: false, x: 0, y: 0 },
        fitRequestId: state.fitRequestId + 1,
        toast: { id: ++toastSeq, text: `Loaded ${design.designName}`, tone: 'info' },
      };
    }

    case 'LOAD_DESIGN': {
      return {
        ...state,
        activeDemoId: action.demoId,
        design: action.design,
        viewState: action.keepViewState ? state.viewState : createInitialViewState([]),
        selection: { modules: [], nets: [] },
        highlight: emptyHighlight(),
        hover: { kind: null },
        contextMenu: { open: false, x: 0, y: 0 },
        fitRequestId: state.fitRequestId + 1,
        toast: { id: ++toastSeq, text: `Loaded IR: ${action.design.designName}`, tone: 'success' },
      };
    }

    case 'RE_ELABORATE': {
      if (!state.activeDemoId) return state;
      const nextDesign = reElaborateDemo(state.activeDemoId, action.overrides);
      if (!nextDesign) return state;
      // Preserve path-anchored viewState across re-elaboration!
      const nextIndex = buildDesignIndex(nextDesign);
      const validSelectionModules = state.selection.modules.filter((p) => nextIndex.moduleByPath.has(p));
      const validSelectionNets = state.selection.nets.filter((p) => nextIndex.allNetByPath.has(p));
      return {
        ...state,
        design: nextDesign,
        selection: { modules: validSelectionModules, nets: validSelectionNets },
        highlight: emptyHighlight(),
        fitRequestId: state.fitRequestId + 1,
        toast: {
          id: ++toastSeq,
          text: `Re-elaborated ${nextDesign.designName} (state preserved)`,
          tone: 'success',
        },
      };
    }

    case 'TOGGLE_COLLAPSE': {
      // Strictly toggle ONLY this module's key — never touch children's keys!
      const current = Boolean(state.viewState.collapsedByPath[action.path]);
      return {
        ...state,
        viewState: {
          ...state.viewState,
          collapsedByPath: {
            ...state.viewState.collapsedByPath,
            [action.path]: !current,
          },
        },
      };
    }

    case 'SET_COLLAPSED': {
      const next = { ...state.viewState.collapsedByPath };
      for (const p of action.paths) {
        next[p] = action.collapsed;
      }
      return { ...state, viewState: { ...state.viewState, collapsedByPath: next } };
    }

    case 'EXPAND_ALL_CONFIRMED': {
      const targets = collectDescendants(action.rootPath, action.index);
      const next = { ...state.viewState.collapsedByPath };
      for (const p of targets) next[p] = false;
      return {
        ...state,
        perfWarning: { open: false, targetPath: '', descendantCount: 0 },
        viewState: { ...state.viewState, collapsedByPath: next },
        toast: { id: ++toastSeq, text: `Expanded ${targets.length} container(s)`, tone: 'info' },
      };
    }

    case 'COLLAPSE_ALL_DESCENDANTS': {
      const targets = collectDescendants(action.rootPath, action.index);
      const next = { ...state.viewState.collapsedByPath };
      for (const p of targets) next[p] = true;
      return {
        ...state,
        viewState: { ...state.viewState, collapsedByPath: next },
        toast: { id: ++toastSeq, text: `Collapsed ${targets.length} container(s)`, tone: 'info' },
      };
    }

    case 'SET_SIDE_MODE': {
      const nextSideModes = { ...state.viewState.sideModes };
      for (const p of action.paths) {
        nextSideModes[p] = {
          ...(nextSideModes[p] ?? {}),
          [action.side]: action.mode,
        };
      }
      return { ...state, viewState: { ...state.viewState, sideModes: nextSideModes } };
    }

    case 'TOGGLE_BUS': {
      const next = { ...state.viewState.expandedBusPaths };
      if (next[action.busKey]) delete next[action.busKey];
      else next[action.busKey] = true;
      return { ...state, viewState: { ...state.viewState, expandedBusPaths: next } };
    }

    case 'TOGGLE_TERMINAL': {
      const next = { ...state.viewState.terminalizedNets };
      for (const np of action.netPaths) {
        const enable = action.force !== undefined ? action.force : !next[np];
        if (enable) next[np] = true;
        else delete next[np];
      }
      return { ...state, viewState: { ...state.viewState, terminalizedNets: next } };
    }

    case 'SET_TERMINAL_BULK': {
      const next = { ...state.viewState.terminalizedNets };
      for (const np of action.netPaths) {
        if (action.enabled) next[np] = true;
        else delete next[np];
      }
      return {
        ...state,
        viewState: { ...state.viewState, terminalizedNets: next },
        toast: {
          id: ++toastSeq,
          text: action.enabled
            ? `Terminalized ${action.netPaths.length} clk/rst net(s)`
            : `Restored ${action.netPaths.length} clk/rst wire(s)`,
          tone: 'info',
        },
      };
    }

    case 'TOGGLE_PARAM_WIRING': {
      const nextShow = !state.viewState.showParamWiring;
      // Clear explicit param side override when toggling global switch so all nodes respond smoothly
      const nextSideModes: typeof state.viewState.sideModes = {};
      for (const [k, v] of Object.entries(state.viewState.sideModes)) {
        const copy = { ...v };
        delete copy.param;
        if (Object.keys(copy).length > 0) nextSideModes[k] = copy;
      }
      return {
        ...state,
        viewState: { ...state.viewState, showParamWiring: nextShow, sideModes: nextSideModes },
      };
    }

    case 'SET_ALIAS': {
      const next = { ...state.viewState.aliases };
      const trimmed = action.alias.trim();
      for (const p of [...action.modules, ...action.nets]) {
        if (trimmed) next[p] = trimmed;
        else delete next[p];
      }
      return { ...state, viewState: { ...state.viewState, aliases: next } };
    }

    case 'SET_COLOR': {
      const next = { ...state.viewState.customColors };
      for (const p of [...action.modules, ...action.nets]) {
        if (action.color) next[p] = action.color;
        else delete next[p];
      }
      return { ...state, viewState: { ...state.viewState, customColors: next } };
    }

    case 'SET_IDE_CONFIG': {
      return {
        ...state,
        viewState: {
          ...state.viewState,
          ideUriTemplate: action.uriTemplate,
          workspaceRootPath: action.workspaceRoot,
        },
      };
    }

    case 'MOVE_MODULES': {
      const nextOverrides = applyConstrainedMove(
        state.viewState.columnOverrides,
        action.containerPath,
        action.movingPaths,
        action.targetCol,
        action.targetOrder,
        action.currentColumns
      );
      return {
        ...state,
        viewState: { ...state.viewState, columnOverrides: nextOverrides },
      };
    }

    case 'RESET_COLUMN': {
      const existing = state.viewState.columnOverrides[action.containerPath];
      if (!existing) return state;
      const copy: Record<string, ColumnOverrideEntry> = { ...existing };
      for (const p of action.modulePaths) delete copy[p];
      const nextOverrides = { ...state.viewState.columnOverrides };
      if (Object.keys(copy).length === 0) delete nextOverrides[action.containerPath];
      else nextOverrides[action.containerPath] = copy;
      return {
        ...state,
        viewState: { ...state.viewState, columnOverrides: nextOverrides },
      };
    }

    case 'SELECT_MODULE': {
      if (!action.additive) {
        return { ...state, selection: { modules: [action.path], nets: [] } };
      }
      const exists = state.selection.modules.includes(action.path);
      return {
        ...state,
        selection: {
          ...state.selection,
          modules: exists
            ? state.selection.modules.filter((p) => p !== action.path)
            : [...state.selection.modules, action.path],
        },
      };
    }

    case 'SELECT_NET': {
      if (!action.additive) {
        return { ...state, selection: { modules: [], nets: [action.path] } };
      }
      const exists = state.selection.nets.includes(action.path);
      return {
        ...state,
        selection: {
          ...state.selection,
          nets: exists
            ? state.selection.nets.filter((p) => p !== action.path)
            : [...state.selection.nets, action.path],
        },
      };
    }

    case 'SET_SELECTION':
      return { ...state, selection: action.selection };

    case 'CLEAR_SELECTION':
      return { ...state, selection: { modules: [], nets: [] } };

    case 'SET_HIGHLIGHT':
      return {
        ...state,
        highlight: {
          modules: new Set(action.modules),
          nets: new Set(action.nets),
          label: action.label,
        },
      };

    case 'CLEAR_HIGHLIGHT':
      return { ...state, highlight: emptyHighlight() };

    case 'SET_HOVER':
      return { ...state, hover: action.hover };

    case 'OPEN_SOURCE':
      return {
        ...state,
        sourceDrawer: { open: true, file: action.file, line: action.line, modulePath: action.modulePath },
      };

    case 'CLOSE_SOURCE':
      return { ...state, sourceDrawer: { ...state.sourceDrawer, open: false } };

    case 'SET_PERF_WARNING':
      return { ...state, perfWarning: action.state };

    case 'OPEN_CONTEXT_MENU':
      return { ...state, contextMenu: { open: true, x: action.x, y: action.y } };

    case 'CLOSE_CONTEXT_MENU':
      return { ...state, contextMenu: { ...state.contextMenu, open: false } };

    case 'OPEN_META_PROMPT':
      return { ...state, metaPrompt: { kind: action.kind, targets: action.targets } };

    case 'CLOSE_META_PROMPT':
      return { ...state, metaPrompt: null };

    case 'TOGGLE_THEME':
      return { ...state, theme: state.theme === 'dark' ? 'light' : 'dark' };

    case 'SHOW_TOAST':
      return { ...state, toast: { id: ++toastSeq, text: action.text, tone: action.tone ?? 'info' } };

    case 'CLEAR_TOAST':
      return { ...state, toast: null };

    case 'REQUEST_FIT':
      return { ...state, fitRequestId: state.fitRequestId + 1 };

    case 'REQUEST_FOCUS_MODULE':
      return { ...state, focusModuleRequest: { path: action.path, id: ++focusSeq } };

    case 'APPLY_SNAPSHOT': {
      const skippedCount = action.summary.skippedPaths.length;
      const msg =
        skippedCount > 0
          ? `Snapshot restored (${action.summary.matchedCount} matched, ${skippedCount} stale path(s) skipped)`
          : `Snapshot restored (${action.summary.matchedCount} entries matched)`;
      return {
        ...state,
        viewState: action.nextState,
        toast: { id: ++toastSeq, text: msg, tone: skippedCount > 0 ? 'warn' : 'success' },
      };
    }

    default:
      return state;
  }
}

interface StoreContextValue {
  state: AppState;
  designIndex: DesignIndex;
  dispatch: React.Dispatch<Action>;
  importSnapshotObject: (raw: unknown) => void;
  highlightConnectedNets: (modulePaths: string[], filterSide: Side | 'all') => void;
  selectConnectedNets: (modulePaths: string[]) => void;
  highlightConnectedModules: (netPaths: string[]) => void;
  selectConnectedModules: (netPaths: string[]) => void;
  requestExpandAll: (rootPath: string) => void;
  jumpToSourceForModule: (modulePath: string) => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(appReducer, undefined, createInitialState);

  const designIndex = useMemo(() => buildDesignIndex(state.design), [state.design]);

  const importSnapshotObject = useCallback(
    (raw: unknown) => {
      const res = importSnapshot(raw, designIndex, state.viewState);
      if (!res.ok) {
        dispatch({ type: 'SHOW_TOAST', text: `Snapshot failed: ${res.error}`, tone: 'warn' });
        return;
      }
      dispatch({ type: 'APPLY_SNAPSHOT', nextState: res.result.nextState, summary: res.result });
    },
    [designIndex, state.viewState]
  );

  const highlightConnectedNets = useCallback(
    (modulePaths: string[], filterSide: Side | 'all') => {
      const targetMods = new Set(modulePaths);
      const matchedNets = new Set<string>();
      for (const mp of modulePaths) {
        const nets = designIndex.netsByModulePath.get(mp) ?? [];
        for (const net of nets) {
          if (filterSide === 'all') {
            matchedNets.add(net.path);
            continue;
          }
          if (filterSide === 'param' && net.kind === 'param') {
            matchedNets.add(net.path);
            continue;
          }
          const matchingEp = net.endpoints.some(
            (ep) => ep.modulePath === mp && ep.direction === filterSide
          );
          if (matchingEp) matchedNets.add(net.path);
        }
      }
      const label = filterSide === 'all' ? 'Connected nets' : `${filterSide} nets`;
      dispatch({ type: 'SET_HIGHLIGHT', modules: targetMods, nets: matchedNets, label });
    },
    [designIndex]
  );

  const selectConnectedNets = useCallback(
    (modulePaths: string[]) => {
      const netSet = new Set<string>();
      for (const mp of modulePaths) {
        for (const net of designIndex.netsByModulePath.get(mp) ?? []) {
          netSet.add(net.path);
        }
      }
      dispatch({ type: 'SET_SELECTION', selection: { modules: [], nets: Array.from(netSet) } });
    },
    [designIndex]
  );

  const highlightConnectedModules = useCallback(
    (netPaths: string[]) => {
      const modSet = new Set<string>();
      for (const np of netPaths) {
        const net = designIndex.allNetByPath.get(np);
        if (!net) continue;
        for (const ep of net.endpoints) modSet.add(ep.modulePath);
      }
      dispatch({ type: 'SET_HIGHLIGHT', modules: modSet, nets: netPaths, label: 'Connected modules' });
    },
    [designIndex]
  );

  const selectConnectedModules = useCallback(
    (netPaths: string[]) => {
      const modSet = new Set<string>();
      for (const np of netPaths) {
        const net = designIndex.allNetByPath.get(np);
        if (!net) continue;
        for (const ep of net.endpoints) modSet.add(ep.modulePath);
      }
      dispatch({ type: 'SET_SELECTION', selection: { modules: Array.from(modSet), nets: [] } });
    },
    [designIndex]
  );

  const requestExpandAll = useCallback(
    (rootPath: string) => {
      const desc = designIndex.descendantCountByPath.get(rootPath) ?? 0;
      if (desc > 40) {
        dispatch({
          type: 'SET_PERF_WARNING',
          state: { open: true, targetPath: rootPath, descendantCount: desc },
        });
        return;
      }
      dispatch({ type: 'EXPAND_ALL_CONFIRMED', rootPath, index: designIndex });
    },
    [designIndex]
  );

  const jumpToSourceForModule = useCallback(
    (modulePath: string) => {
      const mod = designIndex.moduleByPath.get(modulePath);
      if (!mod?.sourceLoc) {
        dispatch({ type: 'SHOW_TOAST', text: `No source location for ${modulePath}`, tone: 'warn' });
        return;
      }
      dispatch({
        type: 'OPEN_SOURCE',
        file: mod.sourceLoc.file,
        line: mod.sourceLoc.line,
        modulePath,
      });
    },
    [designIndex]
  );

  const value: StoreContextValue = {
    state,
    designIndex,
    dispatch,
    importSnapshotObject,
    highlightConnectedNets,
    selectConnectedNets,
    highlightConnectedModules,
    selectConnectedModules,
    requestExpandAll,
    jumpToSourceForModule,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useAppStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useAppStore must be used inside AppStoreProvider');
  return ctx;
}
