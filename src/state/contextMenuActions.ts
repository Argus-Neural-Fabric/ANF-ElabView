import type { DesignIndex, Side, SideDisplayMode } from '../ir/types';
import type { MessageKey } from '../i18n';
import type { ViewState } from './viewState';

export interface SelectionState {
  modules: string[];
  nets: string[];
}

export interface ContextMenuItem {
  id: string;
  labelKey: MessageKey;
  group: 'hierarchy' | 'highlight' | 'select' | 'sides' | 'abstraction' | 'terminal' | 'meta' | 'source';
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
  viewState: ViewState,
  moduleSelCount: number
): ContextMenuItem[] {
  const mod = index.moduleByPath.get(modulePath);
  if (!mod) return [];
  const items: ContextMenuItem[] = [];
  const hasChildren = mod.children.length > 0;
  const isCollapsed = Boolean(viewState.collapsedByPath[modulePath]);

  if (hasChildren) {
    items.push({
      id: isCollapsed ? 'expand-node' : 'collapse-node',
      labelKey: isCollapsed ? 'ctx.expandNode' : 'ctx.collapseNode',
      group: 'hierarchy',
    });
    items.push({ id: 'expand-all', labelKey: 'ctx.expandAll', group: 'hierarchy' });
    items.push({ id: 'collapse-all', labelKey: 'ctx.collapseAll', group: 'hierarchy' });
  }

  items.push(
    { id: 'hl-nets-all', labelKey: 'ctx.hlNetsAll', group: 'highlight' },
    { id: 'hl-nets-input', labelKey: 'ctx.hlNetsInput', group: 'highlight' },
    { id: 'hl-nets-output', labelKey: 'ctx.hlNetsOutput', group: 'highlight' },
    { id: 'hl-nets-param', labelKey: 'ctx.hlNetsParam', group: 'highlight' },
    { id: 'hl-nets-inout', labelKey: 'ctx.hlNetsInout', group: 'highlight' },
    { id: 'sel-nets-all', labelKey: 'ctx.selNetsAll', group: 'select' },
    { id: 'side-input-compress', labelKey: 'ctx.sideInputCompress', group: 'sides', payload: { side: 'input', mode: 'compressed' } },
    { id: 'side-input-expand', labelKey: 'ctx.sideInputExpand', group: 'sides', payload: { side: 'input', mode: 'expanded' } },
    { id: 'side-input-hide', labelKey: 'ctx.sideInputHide', group: 'sides', payload: { side: 'input', mode: 'hidden' } },
    { id: 'side-output-compress', labelKey: 'ctx.sideOutputCompress', group: 'sides', payload: { side: 'output', mode: 'compressed' } },
    { id: 'side-output-expand', labelKey: 'ctx.sideOutputExpand', group: 'sides', payload: { side: 'output', mode: 'expanded' } },
    { id: 'side-output-hide', labelKey: 'ctx.sideOutputHide', group: 'sides', payload: { side: 'output', mode: 'hidden' } },
    { id: 'side-param-expand', labelKey: 'ctx.sideParamExpand', group: 'sides', payload: { side: 'param', mode: 'expanded' } },
    { id: 'side-param-hide', labelKey: 'ctx.sideParamHide', group: 'sides', payload: { side: 'param', mode: 'hidden' } },
    { id: 'side-inout-compress', labelKey: 'ctx.sideInoutCompress', group: 'sides', payload: { side: 'inout', mode: 'compressed' } },
    { id: 'side-inout-expand', labelKey: 'ctx.sideInoutExpand', group: 'sides', payload: { side: 'inout', mode: 'expanded' } },
    { id: 'side-inout-hide', labelKey: 'ctx.sideInoutHide', group: 'sides', payload: { side: 'inout', mode: 'hidden' } }
  );

  if (moduleSelCount >= 2) {
    items.push({ id: 'create-virtual-hier', labelKey: 'ctx.createVirtualHier', group: 'abstraction' });
  }

  items.push(
    { id: 'set-alias', labelKey: 'ctx.setAlias', group: 'meta' },
    { id: 'set-color', labelKey: 'ctx.setColor', group: 'meta' },
    { id: 'clear-color', labelKey: 'ctx.clearColor', group: 'meta' }
  );

  const parentPath = index.parentByPath.get(modulePath);
  if (parentPath && viewState.columnOverrides[parentPath]?.[modulePath]) {
    items.push({ id: 'reset-column', labelKey: 'ctx.resetColumn', group: 'hierarchy' });
  }

  if (mod.sourceLoc) {
    items.push({ id: 'jump-source', labelKey: 'ctx.jumpSource', group: 'source' });
  }

  return items;
}

function getActionsForNet(
  netPath: string,
  index: DesignIndex,
  viewState: ViewState,
  netSelCount: number
): ContextMenuItem[] {
  const net = index.allNetByPath.get(netPath);
  if (!net) return [];
  const isTerm = Boolean(viewState.terminalizedNets[netPath]);
  const items: ContextMenuItem[] = [
    {
      id: isTerm ? 'unterminalize-net' : 'terminalize-net',
      labelKey: isTerm ? 'ctx.unterminalizeNet' : 'ctx.terminalizeNet',
      group: 'terminal',
    },
    { id: 'hl-modules-connected', labelKey: 'ctx.hlModulesConnected', group: 'highlight' },
    { id: 'sel-modules-connected', labelKey: 'ctx.selModulesConnected', group: 'select' },
  ];

  if (netSelCount >= 2) {
    items.push({ id: 'create-custom-bus', labelKey: 'ctx.createCustomBus', group: 'abstraction' });
  }
  items.push({ id: 'add-signal-set', labelKey: 'ctx.addSignalSet', group: 'abstraction' });

  items.push(
    { id: 'set-alias', labelKey: 'ctx.setAlias', group: 'meta' },
    { id: 'set-color', labelKey: 'ctx.setColor', group: 'meta' },
    { id: 'clear-color', labelKey: 'ctx.clearColor', group: 'meta' }
  );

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
    actionLists.push(getActionsForModule(modPath, index, viewState, selection.modules.length));
  }
  for (const netPath of selection.nets) {
    actionLists.push(getActionsForNet(netPath, index, viewState, selection.nets.length));
  }

  if (actionLists.length === 0) return [];

  let commonIds = new Set(actionLists[0].map((a) => a.id));
  for (let i = 1; i < actionLists.length; i++) {
    const nextSet = new Set(actionLists[i].map((a) => a.id));
    commonIds = new Set(Array.from(commonIds).filter((id) => nextSet.has(id)));
  }

  const intersected = actionLists[0].filter((item) => commonIds.has(item.id));

  let prevGroup: ContextMenuItem['group'] | null = null;
  return intersected.map((item) => {
    const separatorBefore = prevGroup !== null && prevGroup !== item.group;
    prevGroup = item.group;
    return { ...item, separatorBefore };
  });
}
