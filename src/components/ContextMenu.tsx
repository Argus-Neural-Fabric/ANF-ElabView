import { useEffect, useRef } from 'react';
import { useI18n } from '../i18n';
import { computeContextMenuActions, type ContextMenuItem } from '../state/contextMenuActions';
import { useAppStore } from '../state/store';

export function ContextMenu() {
  const {
    state,
    designIndex,
    dispatch,
    highlightConnectedNets,
    selectConnectedNets,
    highlightConnectedModules,
    selectConnectedModules,
    requestExpandAll,
    jumpToSourceForModule,
  } = useAppStore();
  const { t } = useI18n();

  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!state.contextMenu.open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        dispatch({ type: 'CLOSE_CONTEXT_MENU' });
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [state.contextMenu.open, dispatch]);

  if (!state.contextMenu.open) return null;

  const actions = computeContextMenuActions(state.selection, designIndex, state.viewState);
  if (actions.length === 0) return null;

  const totalSel = state.selection.modules.length + state.selection.nets.length;

  const handleAction = (item: ContextMenuItem) => {
    dispatch({ type: 'CLOSE_CONTEXT_MENU' });
    const mods = state.selection.modules;
    const nets = state.selection.nets;

    switch (item.id) {
      case 'expand-node':
        dispatch({ type: 'SET_COLLAPSED', paths: mods, collapsed: false });
        break;
      case 'collapse-node':
        dispatch({ type: 'SET_COLLAPSED', paths: mods, collapsed: true });
        break;
      case 'expand-all':
        if (mods.length > 0) requestExpandAll(mods[0]);
        break;
      case 'collapse-all':
        for (const mp of mods) {
          dispatch({
            type: 'COLLAPSE_ALL_DESCENDANTS',
            rootPath: mp,
            index: designIndex,
            toastText: t('toast.collapsedContainers', {
              count: designIndex.descendantCountByPath.get(mp) ?? 1,
            }),
          });
        }
        break;
      case 'hl-nets-all':
        highlightConnectedNets(mods, 'all');
        break;
      case 'hl-nets-input':
        highlightConnectedNets(mods, 'input');
        break;
      case 'hl-nets-output':
        highlightConnectedNets(mods, 'output');
        break;
      case 'hl-nets-param':
        highlightConnectedNets(mods, 'param');
        break;
      case 'hl-nets-inout':
        highlightConnectedNets(mods, 'inout');
        break;
      case 'sel-nets-all':
        selectConnectedNets(mods);
        break;
      case 'hl-modules-connected':
        highlightConnectedModules(nets);
        break;
      case 'sel-modules-connected':
        selectConnectedModules(nets);
        break;
      case 'terminalize-net':
        dispatch({ type: 'TOGGLE_TERMINAL', netPaths: nets, force: true });
        break;
      case 'unterminalize-net':
        dispatch({ type: 'TOGGLE_TERMINAL', netPaths: nets, force: false });
        break;
      case 'create-virtual-hier':
        dispatch({ type: 'OPEN_META_PROMPT', kind: 'create-hier', targets: { ...state.selection } });
        break;
      case 'create-custom-bus':
        dispatch({ type: 'OPEN_META_PROMPT', kind: 'create-bus', targets: { ...state.selection } });
        break;
      case 'add-signal-set':
        dispatch({ type: 'OPEN_META_PROMPT', kind: 'add-signal-set', targets: { ...state.selection } });
        break;
      case 'set-alias':
        dispatch({ type: 'OPEN_META_PROMPT', kind: 'alias', targets: { ...state.selection } });
        break;
      case 'set-color':
        dispatch({ type: 'OPEN_META_PROMPT', kind: 'color', targets: { ...state.selection } });
        break;
      case 'clear-color':
        dispatch({ type: 'SET_COLOR', modules: mods, nets, color: null });
        break;
      case 'reset-column': {
        for (const mp of mods) {
          const parentPath = designIndex.parentByPath.get(mp);
          if (parentPath) {
            dispatch({ type: 'RESET_COLUMN', containerPath: parentPath, modulePaths: [mp] });
          }
        }
        break;
      }
      case 'jump-source':
        if (mods[0]) jumpToSourceForModule(mods[0]);
        break;
      default:
        if (item.payload?.side && item.payload?.mode) {
          dispatch({
            type: 'SET_SIDE_MODE',
            paths: mods,
            side: item.payload.side,
            mode: item.payload.mode,
          });
        }
        break;
    }
  };

  const left = Math.min(state.contextMenu.x, window.innerWidth - 250);
  const top = Math.min(state.contextMenu.y, window.innerHeight - 380);

  return (
    <div ref={menuRef} className="context-menu" style={{ left, top }}>
      <div className="ctx-header">
        {totalSel > 1
          ? t('ctx.commonActions', { count: totalSel })
          : state.selection.modules[0] ?? state.selection.nets[0]}
      </div>
      {actions.map((item) => (
        <div key={item.id}>
          {item.separatorBefore && <div className="ctx-sep" />}
          <button className="ctx-item" onClick={() => handleAction(item)}>
            <span>{t(item.labelKey)}</span>
          </button>
        </div>
      ))}
    </div>
  );
}
