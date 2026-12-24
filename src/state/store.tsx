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
import { useI18n } from '../i18n';
import {
  applyConstrainedMove,
  createInitialViewState,
  DEFAULT_CUSTOM_BUS_COLOR,
  DEFAULT_SIGNAL_SET_COLOR,
  DEFAULT_VIRTUAL_HIER_COLOR,
  importSnapshot,
  isBusRef,
  makeBusRef,
  parseBusRef,
  resolveCustomBusLeafNets,
  wouldCreateBusCycle,
  type AbstractionRule,
  type CustomBusDef,
  type SnapshotImportResult,
  type ViewState,
} from './viewState';
import { mergeEffectiveAbstractions } from './ruleEngine';
import type { SelectionState } from './contextMenuActions';

export type ThemeMode = 'dark' | 'vscode' | 'light';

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

export type MetaPromptKind =
  | 'alias'
  | 'color'
  | 'create-hier'
  | 'rename-hier'
  | 'create-bus'
  | 'add-signal-set';

export type InteractionTool = 'pan' | 'select';

export interface PanelLayoutState {
  leftOpen: boolean;
  rightOpen: boolean;
  bottomOpen: boolean;
  toolbarOpen: boolean;
  leftWidth: number;
  rightWidth: number;
  bottomHeight: number;
}

export interface ZoomCommand {
  kind: 'in' | 'out' | 'reset';
  id: number;
}

const PANELS_STORAGE_KEY = 'anf-elabview.panels';

const DEFAULT_PANELS: PanelLayoutState = {
  leftOpen: true,
  rightOpen: true,
  bottomOpen: false,
  toolbarOpen: true,
  leftWidth: 232,
  rightWidth: 288,
  bottomHeight: 220,
};

function loadInitialPanels(): PanelLayoutState {
  try {
    const raw = window.localStorage.getItem(PANELS_STORAGE_KEY);
    if (!raw) return DEFAULT_PANELS;
    const p = JSON.parse(raw) as Partial<PanelLayoutState>;
    return {
      leftOpen: typeof p.leftOpen === 'boolean' ? p.leftOpen : DEFAULT_PANELS.leftOpen,
      rightOpen: typeof p.rightOpen === 'boolean' ? p.rightOpen : DEFAULT_PANELS.rightOpen,
      bottomOpen: false,
      toolbarOpen: typeof p.toolbarOpen === 'boolean' ? p.toolbarOpen : DEFAULT_PANELS.toolbarOpen,
      leftWidth: typeof p.leftWidth === 'number' ? Math.max(170, Math.min(440, p.leftWidth)) : DEFAULT_PANELS.leftWidth,
      rightWidth: typeof p.rightWidth === 'number' ? Math.max(220, Math.min(480, p.rightWidth)) : DEFAULT_PANELS.rightWidth,
      bottomHeight: typeof p.bottomHeight === 'number' ? Math.max(120, Math.min(460, p.bottomHeight)) : DEFAULT_PANELS.bottomHeight,
    };
  } catch {
    return DEFAULT_PANELS;
  }
}

export function persistPanels(next: PanelLayoutState): void {
  try {
    window.localStorage.setItem(PANELS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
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
  fitRequestId: number;
  zoomCommand: ZoomCommand | null;
  focusModuleRequest: { path: string; id: number } | null;
  metaPrompt: { kind: MetaPromptKind; targets: SelectionState; targetId?: string } | null;
  bridgeModalOpen: boolean;
  shortcutsModalOpen: boolean;
  aboutModalOpen: boolean;
  inspectorTab: 'inspect' | 'abstractions';
  interactionTool: InteractionTool;
  panels: PanelLayoutState;
}

type Action =
  | { type: 'LOAD_DEMO'; demoId: string; toastText?: string }
  | { type: 'LOAD_DESIGN'; design: DesignIR; demoId: string | null; keepViewState?: boolean; toastText?: string }
  | { type: 'RE_ELABORATE'; overrides: Record<string, number | string>; toastText?: string }
  | { type: 'TOGGLE_COLLAPSE'; path: string }
  | { type: 'SET_COLLAPSED'; paths: string[]; collapsed: boolean }
  | { type: 'EXPAND_ALL_CONFIRMED'; rootPath: string; index: DesignIndex; toastText?: string }
  | { type: 'COLLAPSE_ALL_DESCENDANTS'; rootPath: string; index: DesignIndex; toastText?: string }
  | { type: 'SET_SIDE_MODE'; paths: string[]; side: Side; mode: SideDisplayMode }
  | { type: 'TOGGLE_BUS'; busKey: string }
  | { type: 'TOGGLE_TERMINAL'; netPaths: string[]; force?: boolean }
  | { type: 'SET_TERMINAL_BULK'; netPaths: string[]; enabled: boolean; toastText?: string }
  | { type: 'TOGGLE_PARAM_WIRING' }
  | { type: 'SET_ALIAS'; modules: string[]; nets: string[]; alias: string }
  | { type: 'SET_COLOR'; modules: string[]; nets: string[]; color: string | null }
  | { type: 'SET_IDE_CONFIG'; uriTemplate: string; workspaceRoot: string }
  // v0.2 Abstractions
  | { type: 'CREATE_VIRTUAL_HIER'; name: string; memberPaths: string[]; color?: string; toastText?: string }
  | { type: 'RENAME_VIRTUAL_HIER'; id: string; name: string; toastText?: string }
  | { type: 'UPDATE_VIRTUAL_HIER_COLOR'; id: string; color: string }
  | { type: 'DELETE_VIRTUAL_HIER'; id: string }
  | { type: 'CREATE_CUSTOM_BUS'; name: string; memberIds: string[]; color?: string; toastText?: string }
  | { type: 'TOGGLE_CUSTOM_BUS_COLLAPSED'; id: string; isRuleBus?: boolean; ruleId?: string; ruleName?: string; memberIds?: string[] }
  | { type: 'UPDATE_CUSTOM_BUS_COLOR'; id: string; color: string }
  | { type: 'NEST_CUSTOM_BUS'; childBusId: string; parentBusId: string }
  | { type: 'UNNEST_CUSTOM_BUS'; childBusId: string; parentBusId: string }
  | { type: 'DELETE_CUSTOM_BUS'; id: string }
  | { type: 'ADD_RULE'; rule: AbstractionRule; toastText?: string }
  | { type: 'TOGGLE_RULE'; id: string }
  | { type: 'DELETE_RULE'; id: string }
  | { type: 'LOAD_EXAMPLE_RULES'; rules: AbstractionRule[]; toastText?: string }
  | { type: 'CREATE_OR_APPEND_SIGNAL_SET'; name: string; netPaths: string[]; existingId?: string; toastText?: string }
  | { type: 'UPDATE_SIGNAL_SET_COLOR'; id: string; color: string }
  | { type: 'DELETE_SIGNAL_SET'; id: string }
  // Layout dragging
  | {
      type: 'MOVE_MODULES';
      containerPath: string;
      movingPaths: string[];
      targetCol: number;
      targetOrder: number;
      currentColumns: Array<{ colIndex: number; orderedModulePaths: string[] }>;
      anchorPath?: string;
    }
  | { type: 'RESET_COLUMN'; containerPath: string; modulePaths: string[] }
  | { type: 'RESET_ALL_COLUMNS'; toastText?: string }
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
  | { type: 'OPEN_META_PROMPT'; kind: MetaPromptKind; targets: SelectionState; targetId?: string }
  | { type: 'CLOSE_META_PROMPT' }
  | { type: 'SET_BRIDGE_MODAL'; open: boolean }
  | { type: 'SET_SHORTCUTS_MODAL'; open: boolean }
  | { type: 'SET_ABOUT_MODAL'; open: boolean }
  | { type: 'SET_INSPECTOR_TAB'; tab: 'inspect' | 'abstractions' }
  | { type: 'SET_INTERACTION_TOOL'; tool: InteractionTool }
  | { type: 'SET_PANEL_LAYOUT'; patch: Partial<PanelLayoutState> }
  | { type: 'TOGGLE_FOCUS_MODE' }
  | { type: 'REQUEST_ZOOM'; kind: 'in' | 'out' | 'reset' }
  | { type: 'SET_THEME'; theme: ThemeMode }
  | { type: 'TOGGLE_THEME' }
  | { type: 'SHOW_TOAST'; text: string; tone?: 'info' | 'success' | 'warn' }
  | { type: 'CLEAR_TOAST' }
  | { type: 'REQUEST_FIT' }
  | { type: 'REQUEST_FOCUS_MODULE'; path: string }
  | { type: 'APPLY_SNAPSHOT'; nextState: ViewState; summary: SnapshotImportResult; toastText: string };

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
    zoomCommand: null,
    focusModuleRequest: null,
    metaPrompt: null,
    bridgeModalOpen: false,
    shortcutsModalOpen: false,
    aboutModalOpen: false,
    inspectorTab: 'inspect',
    interactionTool: 'pan',
    panels: loadInitialPanels(),
  };
}

let toastSeq = 1;
let focusSeq = 1;
let entitySeq = 1;
let zoomSeq = 1;

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${entitySeq++}`;
}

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
        toast: action.toastText ? { id: ++toastSeq, text: action.toastText, tone: 'info' } : null,
      };
    }

    case 'LOAD_DESIGN': {
      let nextViewState = state.viewState;
      if (!action.keepViewState) {
        const idx = buildDesignIndex(action.design);
        const clkRst = action.design.nets.filter((n) => n.isClockOrReset).map((n) => n.path);
        const collapsedByPath: Record<string, boolean> = {};
        if (action.demoId === null && idx.allModulePaths.length > 30) {
          for (const mp of idx.allModulePaths) {
            const mod = idx.moduleByPath.get(mp);
            const depth = idx.depthByPath.get(mp) ?? 0;
            if (mod && mod.children.length > 0 && depth >= 1) {
              collapsedByPath[mp] = true;
            }
          }
        }
        nextViewState = {
          ...createInitialViewState(clkRst),
          collapsedByPath,
        };
      }
      return {
        ...state,
        activeDemoId: action.demoId,
        design: action.design,
        viewState: nextViewState,
        selection: { modules: [], nets: [] },
        highlight: emptyHighlight(),
        hover: { kind: null },
        contextMenu: { open: false, x: 0, y: 0 },
        fitRequestId: state.fitRequestId + 1,
        toast: action.toastText ? { id: ++toastSeq, text: action.toastText, tone: 'success' } : null,
      };
    }

    case 'RE_ELABORATE': {
      if (!state.activeDemoId) return state;
      const nextDesign = reElaborateDemo(state.activeDemoId, action.overrides);
      if (!nextDesign) return state;
      const nextIndex = buildDesignIndex(nextDesign);
      const validSelectionModules = state.selection.modules.filter((p) => nextIndex.moduleByPath.has(p));
      const validSelectionNets = state.selection.nets.filter((p) => nextIndex.allNetByPath.has(p));
      return {
        ...state,
        design: nextDesign,
        selection: { modules: validSelectionModules, nets: validSelectionNets },
        highlight: emptyHighlight(),
        fitRequestId: state.fitRequestId + 1,
        toast: action.toastText ? { id: ++toastSeq, text: action.toastText, tone: 'success' } : null,
      };
    }

    case 'TOGGLE_COLLAPSE': {
      const current = Boolean(state.viewState.collapsedByPath[action.path]);
      return {
        ...state,
        viewState: {
          ...state.viewState,
          collapsedByPath: { ...state.viewState.collapsedByPath, [action.path]: !current },
        },
      };
    }

    case 'SET_COLLAPSED': {
      const next = { ...state.viewState.collapsedByPath };
      for (const p of action.paths) next[p] = action.collapsed;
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
        toast: action.toastText ? { id: ++toastSeq, text: action.toastText, tone: 'info' } : null,
      };
    }

    case 'COLLAPSE_ALL_DESCENDANTS': {
      const targets = collectDescendants(action.rootPath, action.index);
      const next = { ...state.viewState.collapsedByPath };
      for (const p of targets) next[p] = true;
      return {
        ...state,
        viewState: { ...state.viewState, collapsedByPath: next },
        toast: action.toastText ? { id: ++toastSeq, text: action.toastText, tone: 'info' } : null,
      };
    }

    case 'SET_SIDE_MODE': {
      const nextSideModes = { ...state.viewState.sideModes };
      for (const p of action.paths) {
        nextSideModes[p] = { ...(nextSideModes[p] ?? {}), [action.side]: action.mode };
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
        toast: action.toastText ? { id: ++toastSeq, text: action.toastText, tone: 'info' } : null,
      };
    }

    case 'TOGGLE_PARAM_WIRING': {
      const nextShow = !state.viewState.showParamWiring;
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

    // ---- v0.2 Abstractions ----
    case 'CREATE_VIRTUAL_HIER': {
      const name = action.name.trim();
      if (!name || action.memberPaths.length === 0) return state;
      const vh = {
        id: makeId('vh'),
        name,
        memberPaths: Array.from(new Set(action.memberPaths)),
        color: action.color ?? DEFAULT_VIRTUAL_HIER_COLOR,
      };
      return {
        ...state,
        inspectorTab: 'abstractions',
        viewState: {
          ...state.viewState,
          virtualHierarchies: [...state.viewState.virtualHierarchies, vh],
        },
        toast: action.toastText ? { id: ++toastSeq, text: action.toastText, tone: 'success' } : null,
      };
    }

    case 'RENAME_VIRTUAL_HIER': {
      const name = action.name.trim();
      if (!name) return state;
      return {
        ...state,
        viewState: {
          ...state.viewState,
          virtualHierarchies: state.viewState.virtualHierarchies.map((vh) =>
            vh.id === action.id ? { ...vh, name } : vh
          ),
        },
        toast: action.toastText ? { id: ++toastSeq, text: action.toastText, tone: 'success' } : null,
      };
    }

    case 'UPDATE_VIRTUAL_HIER_COLOR': {
      return {
        ...state,
        viewState: {
          ...state.viewState,
          virtualHierarchies: state.viewState.virtualHierarchies.map((vh) =>
            vh.id === action.id ? { ...vh, color: action.color } : vh
          ),
        },
      };
    }

    case 'DELETE_VIRTUAL_HIER': {
      return {
        ...state,
        viewState: {
          ...state.viewState,
          virtualHierarchies: state.viewState.virtualHierarchies.filter((vh) => vh.id !== action.id),
        },
      };
    }

    case 'CREATE_CUSTOM_BUS': {
      const name = action.name.trim();
      if (!name || action.memberIds.length === 0) return state;
      const bus: CustomBusDef = {
        id: makeId('bus'),
        name,
        memberIds: Array.from(new Set(action.memberIds)),
        color: action.color ?? DEFAULT_CUSTOM_BUS_COLOR,
        collapsed: true,
      };
      return {
        ...state,
        inspectorTab: 'abstractions',
        viewState: {
          ...state.viewState,
          customBuses: [...state.viewState.customBuses, bus],
        },
        toast: action.toastText ? { id: ++toastSeq, text: action.toastText, tone: 'success' } : null,
      };
    }

    case 'TOGGLE_CUSTOM_BUS_COLLAPSED': {
      const existing = state.viewState.customBuses.find((b) => b.id === action.id);
      if (existing) {
        return {
          ...state,
          viewState: {
            ...state.viewState,
            customBuses: state.viewState.customBuses.map((b) =>
              b.id === action.id ? { ...b, collapsed: !b.collapsed } : b
            ),
          },
        };
      }
      // Persist collapsed override for a rule-derived bus
      if (action.isRuleBus && action.ruleId) {
        const stub: CustomBusDef = {
          id: action.id,
          name: action.ruleName ?? action.id,
          memberIds: action.memberIds ?? [],
          collapsed: false,
          fromRuleId: action.ruleId,
        };
        return {
          ...state,
          viewState: {
            ...state.viewState,
            customBuses: [...state.viewState.customBuses, stub],
          },
        };
      }
      return state;
    }

    case 'UPDATE_CUSTOM_BUS_COLOR': {
      return {
        ...state,
        viewState: {
          ...state.viewState,
          customBuses: state.viewState.customBuses.map((b) =>
            b.id === action.id ? { ...b, color: action.color } : b
          ),
        },
      };
    }

    case 'NEST_CUSTOM_BUS': {
      if (wouldCreateBusCycle(action.parentBusId, action.childBusId, state.viewState.customBuses)) {
        return state;
      }
      const ref = makeBusRef(action.childBusId);
      return {
        ...state,
        viewState: {
          ...state.viewState,
          customBuses: state.viewState.customBuses.map((b) => {
            if (b.id !== action.parentBusId) return b;
            if (b.memberIds.includes(ref)) return b;
            return { ...b, memberIds: [...b.memberIds, ref] };
          }),
        },
      };
    }

    case 'UNNEST_CUSTOM_BUS': {
      const ref = makeBusRef(action.childBusId);
      return {
        ...state,
        viewState: {
          ...state.viewState,
          customBuses: state.viewState.customBuses.map((b) =>
            b.id === action.parentBusId
              ? { ...b, memberIds: b.memberIds.filter((m) => m !== ref) }
              : b
          ),
        },
      };
    }

    case 'DELETE_CUSTOM_BUS': {
      const ref = makeBusRef(action.id);
      return {
        ...state,
        viewState: {
          ...state.viewState,
          customBuses: state.viewState.customBuses
            .filter((b) => b.id !== action.id)
            .map((b) => ({
              ...b,
              memberIds: b.memberIds.filter((m) => !(isBusRef(m) && parseBusRef(m) === action.id) && m !== ref),
            })),
        },
      };
    }

    case 'ADD_RULE': {
      return {
        ...state,
        viewState: {
          ...state.viewState,
          rules: [...state.viewState.rules, action.rule],
        },
        toast: action.toastText ? { id: ++toastSeq, text: action.toastText, tone: 'success' } : null,
      };
    }

    case 'TOGGLE_RULE': {
      return {
        ...state,
        viewState: {
          ...state.viewState,
          rules: state.viewState.rules.map((r) =>
            r.id === action.id ? { ...r, enabled: !r.enabled } : r
          ),
        },
      };
    }

    case 'DELETE_RULE': {
      return {
        ...state,
        viewState: {
          ...state.viewState,
          rules: state.viewState.rules.filter((r) => r.id !== action.id),
          customBuses: state.viewState.customBuses.filter((b) => b.fromRuleId !== action.id),
        },
      };
    }

    case 'LOAD_EXAMPLE_RULES': {
      const existingNames = new Set(state.viewState.rules.map((r) => r.targetName));
      const toAdd = action.rules.filter((r) => !existingNames.has(r.targetName));
      return {
        ...state,
        viewState: {
          ...state.viewState,
          rules: [...state.viewState.rules, ...toAdd],
        },
        toast: action.toastText ? { id: ++toastSeq, text: action.toastText, tone: 'success' } : null,
      };
    }

    case 'CREATE_OR_APPEND_SIGNAL_SET': {
      const existing = action.existingId
        ? state.viewState.signalSets.find((s) => s.id === action.existingId)
        : undefined;
      if (existing) {
        const merged = Array.from(new Set([...existing.netPaths, ...action.netPaths]));
        return {
          ...state,
          inspectorTab: 'abstractions',
          viewState: {
            ...state.viewState,
            signalSets: state.viewState.signalSets.map((s) =>
              s.id === existing.id ? { ...s, netPaths: merged } : s
            ),
          },
          toast: action.toastText ? { id: ++toastSeq, text: action.toastText, tone: 'success' } : null,
        };
      }
      const name = action.name.trim();
      if (!name || action.netPaths.length === 0) return state;
      return {
        ...state,
        inspectorTab: 'abstractions',
        viewState: {
          ...state.viewState,
          signalSets: [
            ...state.viewState.signalSets,
            {
              id: makeId('ss'),
              name,
              netPaths: Array.from(new Set(action.netPaths)),
              color: DEFAULT_SIGNAL_SET_COLOR,
            },
          ],
        },
        toast: action.toastText ? { id: ++toastSeq, text: action.toastText, tone: 'success' } : null,
      };
    }

    case 'UPDATE_SIGNAL_SET_COLOR': {
      return {
        ...state,
        viewState: {
          ...state.viewState,
          signalSets: state.viewState.signalSets.map((s) =>
            s.id === action.id ? { ...s, color: action.color } : s
          ),
        },
      };
    }

    case 'DELETE_SIGNAL_SET': {
      return {
        ...state,
        viewState: {
          ...state.viewState,
          signalSets: state.viewState.signalSets.filter((s) => s.id !== action.id),
        },
      };
    }

    // ---- Dragging & Selection ----
    case 'MOVE_MODULES': {
      const nextOverrides = applyConstrainedMove(
        state.viewState.columnOverrides,
        action.containerPath,
        action.movingPaths,
        action.targetCol,
        action.targetOrder,
        action.currentColumns,
        action.anchorPath
      );
      return { ...state, viewState: { ...state.viewState, columnOverrides: nextOverrides } };
    }

    case 'RESET_ALL_COLUMNS':
      return {
        ...state,
        viewState: { ...state.viewState, columnOverrides: {} },
        toast: action.toastText ? { id: ++toastSeq, text: action.toastText, tone: 'info' } : null,
      };

    case 'RESET_COLUMN': {
      const existing = state.viewState.columnOverrides[action.containerPath];
      if (!existing) return state;
      const copy: Record<string, ColumnOverrideEntry> = { ...existing };
      for (const p of action.modulePaths) delete copy[p];
      const nextOverrides = { ...state.viewState.columnOverrides };
      if (Object.keys(copy).length === 0) delete nextOverrides[action.containerPath];
      else nextOverrides[action.containerPath] = copy;
      return { ...state, viewState: { ...state.viewState, columnOverrides: nextOverrides } };
    }

    case 'SELECT_MODULE': {
      if (!action.additive) return { ...state, selection: { modules: [action.path], nets: [] } };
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
      if (!action.additive) return { ...state, selection: { modules: [], nets: [action.path] } };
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

    case 'OPEN_SOURCE': {
      const nextPanels = { ...state.panels, bottomOpen: true };
      return {
        ...state,
        panels: nextPanels,
        sourceDrawer: { open: true, file: action.file, line: action.line, modulePath: action.modulePath },
      };
    }

    case 'CLOSE_SOURCE':
      return {
        ...state,
        panels: { ...state.panels, bottomOpen: false },
        sourceDrawer: { ...state.sourceDrawer, open: false },
      };

    case 'SET_PERF_WARNING':
      return { ...state, perfWarning: action.state };

    case 'OPEN_CONTEXT_MENU':
      return { ...state, contextMenu: { open: true, x: action.x, y: action.y } };

    case 'CLOSE_CONTEXT_MENU':
      return { ...state, contextMenu: { ...state.contextMenu, open: false } };

    case 'OPEN_META_PROMPT':
      return {
        ...state,
        metaPrompt: { kind: action.kind, targets: action.targets, targetId: action.targetId },
      };

    case 'CLOSE_META_PROMPT':
      return { ...state, metaPrompt: null };

    case 'SET_BRIDGE_MODAL':
      return { ...state, bridgeModalOpen: action.open };

    case 'SET_SHORTCUTS_MODAL':
      return { ...state, shortcutsModalOpen: action.open };

    case 'SET_ABOUT_MODAL':
      return { ...state, aboutModalOpen: action.open };

    case 'SET_INSPECTOR_TAB':
      return { ...state, inspectorTab: action.tab };

    case 'SET_INTERACTION_TOOL':
      return { ...state, interactionTool: action.tool };

    case 'SET_PANEL_LAYOUT': {
      const nextPanels = { ...state.panels, ...action.patch };
      persistPanels(nextPanels);
      return {
        ...state,
        panels: nextPanels,
        sourceDrawer:
          typeof action.patch.bottomOpen === 'boolean'
            ? { ...state.sourceDrawer, open: action.patch.bottomOpen }
            : state.sourceDrawer,
      };
    }

    case 'TOGGLE_FOCUS_MODE': {
      const anyOpen = state.panels.leftOpen || state.panels.rightOpen || state.panels.bottomOpen;
      const nextPanels = anyOpen
        ? { ...state.panels, leftOpen: false, rightOpen: false, bottomOpen: false }
        : { ...state.panels, leftOpen: true, rightOpen: true };
      persistPanels(nextPanels);
      return {
        ...state,
        panels: nextPanels,
        sourceDrawer: anyOpen ? { ...state.sourceDrawer, open: false } : state.sourceDrawer,
      };
    }

    case 'REQUEST_ZOOM':
      return { ...state, zoomCommand: { kind: action.kind, id: ++zoomSeq } };

    case 'SET_THEME':
      return { ...state, theme: action.theme };

    case 'TOGGLE_THEME': {
      const next: ThemeMode =
        state.theme === 'dark' ? 'vscode' : state.theme === 'vscode' ? 'light' : 'dark';
      return { ...state, theme: next };
    }

    case 'SHOW_TOAST':
      return { ...state, toast: { id: ++toastSeq, text: action.text, tone: action.tone ?? 'info' } };

    case 'CLEAR_TOAST':
      return { ...state, toast: null };

    case 'REQUEST_FIT':
      return { ...state, fitRequestId: state.fitRequestId + 1 };

    case 'REQUEST_FOCUS_MODULE':
      return { ...state, focusModuleRequest: { path: action.path, id: ++focusSeq } };

    case 'APPLY_SNAPSHOT':
      return {
        ...state,
        viewState: action.nextState,
        toast: {
          id: ++toastSeq,
          text: action.toastText,
          tone: action.summary.skippedPaths.length > 0 ? 'warn' : 'success',
        },
      };

    default:
      return state;
  }
}

interface StoreContextValue {
  state: AppState;
  designIndex: DesignIndex;
  effectiveAbstractions: ReturnType<typeof mergeEffectiveAbstractions>;
  dispatch: React.Dispatch<Action>;
  importSnapshotObject: (raw: unknown) => void;
  highlightConnectedNets: (modulePaths: string[], filterSide: Side | 'all') => void;
  selectConnectedNets: (modulePaths: string[]) => void;
  highlightConnectedModules: (netPaths: string[]) => void;
  selectConnectedModules: (netPaths: string[]) => void;
  highlightSignalSet: (netPaths: string[], name: string) => void;
  highlightCustomBus: (busId: string) => void;
  requestExpandAll: (rootPath: string) => void;
  jumpToSourceForModule: (modulePath: string) => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [state, dispatch] = useReducer(appReducer, undefined, createInitialState);

  const designIndex = useMemo(() => buildDesignIndex(state.design), [state.design]);
  const effectiveAbstractions = useMemo(
    () => mergeEffectiveAbstractions(state.viewState, designIndex),
    [state.viewState, designIndex]
  );

  const importSnapshotObject = useCallback(
    (raw: unknown) => {
      const res = importSnapshot(raw, designIndex, state.viewState);
      if (!res.ok) {
        dispatch({ type: 'SHOW_TOAST', text: t('toast.snapFailed', { error: res.error }), tone: 'warn' });
        return;
      }
      const toastText =
        res.result.skippedPaths.length > 0
          ? t('toast.snapRestoredPartial', {
              matched: res.result.matchedCount,
              skipped: res.result.skippedPaths.length,
            })
          : t('toast.snapRestored', { matched: res.result.matchedCount });
      dispatch({ type: 'APPLY_SNAPSHOT', nextState: res.result.nextState, summary: res.result, toastText });
    },
    [designIndex, state.viewState, t]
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
      const label =
        filterSide === 'all'
          ? t('highlight.connectedNets')
          : t('highlight.sideNets', { side: filterSide });
      dispatch({ type: 'SET_HIGHLIGHT', modules: targetMods, nets: matchedNets, label });
    },
    [designIndex, t]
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
      dispatch({
        type: 'SET_HIGHLIGHT',
        modules: modSet,
        nets: netPaths,
        label: t('highlight.connectedModules'),
      });
    },
    [designIndex, t]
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

  const highlightSignalSet = useCallback(
    (netPaths: string[], name: string) => {
      const modSet = new Set<string>();
      for (const np of netPaths) {
        const net = designIndex.allNetByPath.get(np);
        if (!net) continue;
        for (const ep of net.endpoints) modSet.add(ep.modulePath);
      }
      dispatch({
        type: 'SET_HIGHLIGHT',
        modules: modSet,
        nets: netPaths,
        label: t('highlight.signalSet', { name }),
      });
    },
    [designIndex, t]
  );

  const highlightCustomBus = useCallback(
    (busId: string) => {
      const bus = effectiveAbstractions.customBuses.find((b) => b.id === busId);
      if (!bus) return;
      const leaves = resolveCustomBusLeafNets(busId, effectiveAbstractions.customBuses);
      const modSet = new Set<string>();
      for (const np of leaves) {
        const net = designIndex.allNetByPath.get(np);
        if (!net) continue;
        for (const ep of net.endpoints) modSet.add(ep.modulePath);
      }
      dispatch({ type: 'SET_HIGHLIGHT', modules: modSet, nets: leaves, label: bus.name });
    },
    [designIndex, effectiveAbstractions.customBuses]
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
      dispatch({
        type: 'EXPAND_ALL_CONFIRMED',
        rootPath,
        index: designIndex,
        toastText: t('toast.expandedContainers', { count: desc || 1 }),
      });
    },
    [designIndex, t]
  );

  const jumpToSourceForModule = useCallback(
    (modulePath: string) => {
      const mod = designIndex.moduleByPath.get(modulePath);
      if (!mod?.sourceLoc) {
        dispatch({
          type: 'SHOW_TOAST',
          text: t('toast.noSourceLoc', { path: modulePath }),
          tone: 'warn',
        });
        return;
      }
      dispatch({
        type: 'OPEN_SOURCE',
        file: mod.sourceLoc.file,
        line: mod.sourceLoc.line,
        modulePath,
      });
    },
    [designIndex, t]
  );

  const value: StoreContextValue = {
    state,
    designIndex,
    effectiveAbstractions,
    dispatch,
    importSnapshotObject,
    highlightConnectedNets,
    selectConnectedNets,
    highlightConnectedModules,
    selectConnectedModules,
    highlightSignalSet,
    highlightCustomBus,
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
