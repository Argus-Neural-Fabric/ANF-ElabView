import {
  BoxSelect,
  Cpu,
  GitBranch,
  Hand,
  Maximize2,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Radio,
} from 'lucide-react';
import { DEMO_REGISTRY } from '../demos';
import { useI18n } from '../i18n';
import { useAppStore } from '../state/store';

export function QuickStrip() {
  const { state, dispatch } = useAppStore();
  const { t } = useI18n();

  if (!state.panels.toolbarOpen) return null;

  const clkRstNetPaths = state.design.nets.filter((n) => n.isClockOrReset).map((n) => n.path);
  const allClkTerminalized =
    clkRstNetPaths.length > 0 &&
    clkRstNetPaths.every((np) => Boolean(state.viewState.terminalizedNets[np]));

  return (
    <div className="quickstrip">
      <div className="quickstrip-group">
        <select
          className="qs-select"
          value={state.activeDemoId ?? '__custom__'}
          onChange={(e) => {
            if (e.target.value !== '__custom__') {
              const spec = DEMO_REGISTRY.find((d) => d.id === e.target.value);
              dispatch({
                type: 'LOAD_DEMO',
                demoId: e.target.value,
                toastText: spec ? t('toast.loadedDemo', { name: spec.label }) : undefined,
              });
            }
          }}
          aria-label={t('app.demoAriaLabel')}
        >
          {DEMO_REGISTRY.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
          {!state.activeDemoId && <option value="__custom__">{state.design.designName}</option>}
        </select>

        <span className="qs-sep" />

        <button
          className={`qs-btn ${state.interactionTool === 'pan' ? 'active' : ''}`}
          onClick={() => dispatch({ type: 'SET_INTERACTION_TOOL', tool: 'pan' })}
          title={t('quick.toolPanTitle')}
        >
          <Hand size={13} />
          <span>{t('quick.toolPan')}</span>
        </button>
        <button
          className={`qs-btn ${state.interactionTool === 'select' ? 'active' : ''}`}
          onClick={() => dispatch({ type: 'SET_INTERACTION_TOOL', tool: 'select' })}
          title={t('quick.toolSelectTitle')}
        >
          <BoxSelect size={13} />
          <span>{t('quick.toolSelect')}</span>
        </button>

        <span className="qs-sep" />

        <button
          className="qs-btn"
          onClick={() => dispatch({ type: 'REQUEST_FIT' })}
          title={t('toolbar.fitTitle')}
        >
          <Maximize2 size={13} />
          <span>{t('toolbar.fit')}</span>
        </button>

        <button
          className={`qs-btn ${state.viewState.showParamWiring ? 'active' : ''}`}
          onClick={() => dispatch({ type: 'TOGGLE_PARAM_WIRING' })}
          title={t('toolbar.paramWiringTitle')}
        >
          <GitBranch size={13} />
          <span>{t('toolbar.paramWiring')}</span>
        </button>

        {clkRstNetPaths.length > 0 && (
          <button
            className={`qs-btn ${allClkTerminalized ? 'active' : ''}`}
            onClick={() =>
              dispatch({
                type: 'SET_TERMINAL_BULK',
                netPaths: clkRstNetPaths,
                enabled: !allClkTerminalized,
                toastText: !allClkTerminalized
                  ? t('toast.terminalizedClk', { count: clkRstNetPaths.length })
                  : t('toast.restoredClk', { count: clkRstNetPaths.length }),
              })
            }
            title={t('toolbar.clkTermsTitle')}
          >
            <Radio size={13} />
            <span>{allClkTerminalized ? t('toolbar.clkTermsActive') : t('toolbar.clkTermsAction')}</span>
          </button>
        )}

        <button
          className="qs-btn"
          onClick={() => dispatch({ type: 'SET_BRIDGE_MODAL', open: true })}
          title={t('toolbar.svBridgeTitle')}
        >
          <Cpu size={13} />
          <span>{t('toolbar.svBridge')}</span>
        </button>
      </div>

      <div className="quickstrip-group">
        <button
          className={`qs-icon-btn ${state.panels.leftOpen ? 'active' : ''}`}
          onClick={() => dispatch({ type: 'SET_PANEL_LAYOUT', patch: { leftOpen: !state.panels.leftOpen } })}
          title={t('quick.toggleLeft')}
        >
          <PanelLeft size={13} />
        </button>
        <button
          className={`qs-icon-btn ${state.panels.bottomOpen ? 'active' : ''}`}
          onClick={() => dispatch({ type: 'SET_PANEL_LAYOUT', patch: { bottomOpen: !state.panels.bottomOpen } })}
          title={t('quick.toggleBottom')}
        >
          <PanelBottom size={13} />
        </button>
        <button
          className={`qs-icon-btn ${state.panels.rightOpen ? 'active' : ''}`}
          onClick={() => dispatch({ type: 'SET_PANEL_LAYOUT', patch: { rightOpen: !state.panels.rightOpen } })}
          title={t('quick.toggleRight')}
        >
          <PanelRight size={13} />
        </button>
      </div>
    </div>
  );
}
