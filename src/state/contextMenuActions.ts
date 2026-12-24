import type { DesignIndex, Side, SideDisplayMode } from '../ir/types';
import type { ViewState } from './viewState';

export interface SelectionState {
  modules: string[];
  nets: string[];
}

export interface ContextMenuItem {
  id: string;
  label: string;
  group: 'hierarchy' | 'highlight' | 'select' | 'sides' | 'bus' | 'terminal' | 'meta' | 'source';
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  checked?: boolean;
  separatorBefore?: boolean;
  payload?: {
    side?: Side;
    mode?: SideDisplayMode;
  };
}

function getActionsForModule(
  modulePath: string,
  index: DesignIndex,
  viewState: ViewState
): ContextMenuItem[] {
  const mod = index.moduleByPath.get(modulePath);
  if (!mod) return [];
  const items: ContextMenuItem[] = [];
  const hasChildren = mod.children.length > 0;
  const isCollapsed = Boolean(viewState.collapsedByPath[modulePath]);

  if (hasChildren) {
    items.push({
      id: isCollapsed ? 'expand-node' : 'collapse-node',
      label: isCollapsed ? 'Expand Module' : 'Collapse Module',
      group: 'hierarchy',
    });
    items.push({
      id: 'expand-all',
      label: 'Expand All Descendants',
      group: 'hierarchy',
    });
    items.push({
      id: 'collapse-all',
      label: 'Collapse All Descendants',
      group: 'hierarchy',
    });
  }

  items.push(
    { id: 'hl-nets-all', label: 'Highlight All Connected Nets', group: 'highlight' },
    { id: 'hl-nets-input', label: 'Highlight Input Nets', group: 'highlight' },
    { id: 'hl-nets-output', label: 'Highlight Output Nets', group: 'highlight' },
    { id: 'hl-nets-param', label: 'Highlight Parameter Nets', group: 'highlight' },
    { id: 'hl-nets-inout', label: 'Highlight Inout Nets', group: 'highlight' },
    { id: 'sel-nets-all', label: 'Select Connected Nets', group: 'select' },
    { id: 'side-input-compress', label: 'Compress Left (input) Pins', group: 'sides', payload: { side: 'input', mode: 'compressed' } },
    { id: 'side-input-expand', label: 'Expand Left (input) Pins', group: 'sides', payload: { side: 'input', mode: 'expanded' } },
    { id: 'side-input-hide', label: 'Hide Left (input) Pins', group: 'sides', payload: { side: 'input', mode: 'hidden' } },
    { id: 'side-output-compress', label: 'Compress Right (output) Pins', group: 'sides', payload: { side: 'output', mode: 'compressed' } },
    { id: 'side-output-expand', label: 'Expand Right (output) Pins', group: 'sides', payload: { side: 'output', mode: 'expanded' } },
    { id: 'side-output-hide', label: 'Hide Right (output) Pins', group: 'sides', payload: { side: 'output', mode: 'hidden' } },
    { id: 'side-param-expand', label: 'Show Top (param) Pins', group: 'sides', payload: { side: 'param', mode: 'expanded' } },
    { id: 'side-param-hide', label: 'Hide Top (param) Pins', group: 'sides', payload: { side: 'param', mode: 'hidden' } },
    { id: 'side-inout-compress', label: 'Compress Bottom (inout) Pins', group: 'sides', payload: { side: 'inout', mode: 'compressed' } },
    { id: 'side-inout-expand', label: 'Expand Bottom (inout) Pins', group: 'sides', payload: { side: 'inout', mode: 'expanded' } },
    { id: 'side-inout-hide', label: 'Hide Bottom (inout) Pins', group: 'sides', payload: { side: 'inout', mode: 'hidden' } },
    { id: 'set-alias', label: 'Set Alias…', group: 'meta' },
    { id: 'set-color', label: 'Set Custom Color…', group: 'meta' },
    { id: 'clear-color', label: 'Reset Custom Color', group: 'meta' }
  );

  const parentPath = index.parentByPath.get(modulePath);
  if (parentPath && viewState.columnOverrides[parentPath]?.[modulePath]) {
    items.push({ id: 'reset-column', label: 'Reset Column Position', group: 'hierarchy' });
  }

  if (mod.sourceLoc) {
    items.push({ id: 'jump-source', label: 'Jump to Source', group: 'source' });
  }

  return items;
}

function getActionsForNet(
  netPath: string,
  index: DesignIndex,
  viewState: ViewState
): ContextMenuItem[] {
  const net = index.allNetByPath.get(netPath);
  if (!net) return [];
  const isTerm = Boolean(viewState.terminalizedNets[netPath]);
  const items: ContextMenuItem[] = [
    {
      id: isTerm ? 'unterminalize-net' : 'terminalize-net',
      label: isTerm ? 'Restore Physical Wire' : 'Convert to Virtual Terminal',
      group: 'terminal',
    },
    { id: 'hl-modules-connected', label: 'Highlight Connected Modules', group: 'highlight' },
    { id: 'sel-modules-connected', label: 'Select Connected Modules', group: 'select' },
    { id: 'set-alias', label: 'Set Alias…', group: 'meta' },
    { id: 'set-color', label: 'Set Custom Color…', group: 'meta' },
    { id: 'clear-color', label: 'Reset Custom Color', group: 'meta' },
  ];

  return items;
}

/**
 * Computes the strict intersection of legal context menu actions across all
 * currently selected objects (modules and/or nets).
 */
export function computeContextMenuActions(
  selection: SelectionState,
  index: DesignIndex,
  viewState: ViewState
): ContextMenuItem[] {
  const actionLists: ContextMenuItem[][] = [];

  for (const modPath of selection.modules) {
    actionLists.push(getActionsForModule(modPath, index, viewState));
  }
  for (const netPath of selection.nets) {
    actionLists.push(getActionsForNet(netPath, index, viewState));
  }

  if (actionLists.length === 0) return [];

  // Strict intersection by action id, preserving order of the first target
  let commonIds = new Set(actionLists[0].map((a) => a.id));
  for (let i = 1; i < actionLists.length; i++) {
    const nextSet = new Set(actionLists[i].map((a) => a.id));
    commonIds = new Set(Array.from(commonIds).filter((id) => nextSet.has(id)));
  }

  const intersected = actionLists[0].filter((item) => commonIds.has(item.id));

  // Add subtle group separators for readable menus
  let prevGroup: ContextMenuItem['group'] | null = null;
  return intersected.map((item) => {
    const separatorBefore = prevGroup !== null && prevGroup !== item.group;
    prevGroup = item.group;
    return { ...item, separatorBefore };
  });
}
