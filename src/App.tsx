import { useEffect, useMemo, useState } from 'react';
import { computeLayout } from './layout/columnSolver';
import { validateDesignIR } from './ir/validate';
import { useI18n } from './i18n';
import { AppStoreProvider, useAppStore } from './state/store';
import { MenuBar } from './components/MenuBar';
import { QuickStrip } from './components/QuickStrip';
import { StatusBar } from './components/StatusBar';
import { HierarchySidebar } from './components/HierarchySidebar';
import { InspectorPanel } from './components/InspectorPanel';
import { SourceDrawer } from './components/SourceDrawer';
import { ContextMenu } from './components/ContextMenu';
import { PerfWarningModal } from './components/PerfWarningModal';
import { MetaPromptModal } from './components/MetaPromptModal';
import { BridgeModal } from './components/BridgeModal';
import { HelpModals } from './components/HelpModals';
import { CanvasViewport } from './canvas/CanvasViewport';

function WorkstationShell() {
  const { state, effectiveAbstractions, dispatch } = useAppStore();
  const { t } = useI18n();
  const [currentZoom, setCurrentZoom] = useState(0.7);

  // When launched from the portable executable (`anf-elabview`), check for a CLI-preloaded design
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/v1/initial');
        if (!res.ok) return;
        const data = (await res.json()) as { hasInitial?: boolean; design?: unknown };
        if (cancelled || !data.hasInitial || !data.design) return;
        const validated = validateDesignIR(data.design);
        if (validated.ok) {
          dispatch({
            type: 'LOAD_DESIGN',
            design: validated.design,
            demoId: null,
            toastText: t('toast.loadedIr', { name: validated.design.designName }),
          });
        }
      } catch {
        // Standalone Vite dev / offline single-file mode — ignore cleanly
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const layout = useMemo(
    () =>
      computeLayout(state.design, {
        collapsedByPath: state.viewState.collapsedByPath,
        columnOverrides: state.viewState.columnOverrides,
        sideModes: state.viewState.sideModes,
        expandedBusPaths: state.viewState.expandedBusPaths,
        terminalizedNets: state.viewState.terminalizedNets,
        aliases: state.viewState.aliases,
        showParamWiring: state.viewState.showParamWiring,
        virtualHierarchies: effectiveAbstractions.virtualHierarchies,
        customBuses: effectiveAbstractions.customBuses,
      }),
    [
      state.design,
      state.viewState.collapsedByPath,
      state.viewState.columnOverrides,
      state.viewState.sideModes,
      state.viewState.expandedBusPaths,
      state.viewState.terminalizedNets,
      state.viewState.aliases,
      state.viewState.showParamWiring,
      effectiveAbstractions.virtualHierarchies,
      effectiveAbstractions.customBuses,
    ]
  );

  useEffect(() => {
    if (!state.toast) return;
    const timer = window.setTimeout(() => dispatch({ type: 'CLEAR_TOAST' }), 3200);
    return () => window.clearTimeout(timer);
  }, [state.toast, dispatch]);

  const startResize = (edge: 'left' | 'right' | 'bottom', e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const origLeft = state.panels.leftWidth;
    const origRight = state.panels.rightWidth;
    const origBottom = state.panels.bottomHeight;

    const onMove = (ev: PointerEvent) => {
      if (edge === 'left') {
        const w = Math.max(170, Math.min(440, origLeft + (ev.clientX - startX)));
        dispatch({ type: 'SET_PANEL_LAYOUT', patch: { leftWidth: w } });
      } else if (edge === 'right') {
        const w = Math.max(220, Math.min(480, origRight - (ev.clientX - startX)));
        dispatch({ type: 'SET_PANEL_LAYOUT', patch: { rightWidth: w } });
      } else {
        const h = Math.max(120, Math.min(460, origBottom - (ev.clientY - startY)));
        dispatch({ type: 'SET_PANEL_LAYOUT', patch: { bottomHeight: h } });
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div className="app-root" data-theme={state.theme}>
      <MenuBar />
      <QuickStrip />
      <div className="workspace-body">
        {state.panels.leftOpen && (
          <>
            <HierarchySidebar />
            <div
              className="resize-handle-v"
              onPointerDown={(e) => startResize('left', e)}
              role="separator"
              aria-orientation="vertical"
            />
          </>
        )}

        <main className="center-column">
          <CanvasViewport layout={layout} onZoomChange={setCurrentZoom} />
          {state.panels.bottomOpen && (
            <>
              <div
                className="resize-handle-h"
                onPointerDown={(e) => startResize('bottom', e)}
                role="separator"
                aria-orientation="horizontal"
              />
              <SourceDrawer />
            </>
          )}
        </main>

        {state.panels.rightOpen && (
          <>
            <div
              className="resize-handle-v"
              onPointerDown={(e) => startResize('right', e)}
              role="separator"
              aria-orientation="vertical"
            />
            <InspectorPanel />
          </>
        )}
      </div>
      <StatusBar layout={layout} zoom={currentZoom} />

      <ContextMenu />
      <PerfWarningModal />
      <MetaPromptModal />
      <BridgeModal />
      <HelpModals />
      {state.toast && <div className={`toast ${state.toast.tone}`}>{state.toast.text}</div>}
    </div>
  );
}

export function App() {
  return (
    <AppStoreProvider>
      <WorkstationShell />
    </AppStoreProvider>
  );
}
