import { useEffect, useMemo } from 'react';
import { computeLayout } from './layout/columnSolver';
import { AppStoreProvider, useAppStore } from './state/store';
import { Toolbar } from './components/Toolbar';
import { HierarchySidebar } from './components/HierarchySidebar';
import { InspectorPanel } from './components/InspectorPanel';
import { SourceDrawer } from './components/SourceDrawer';
import { ContextMenu } from './components/ContextMenu';
import { PerfWarningModal } from './components/PerfWarningModal';
import { MetaPromptModal } from './components/MetaPromptModal';
import { BridgeModal } from './components/BridgeModal';
import { CanvasViewport } from './canvas/CanvasViewport';

function WorkstationShell() {
  const { state, effectiveAbstractions, dispatch } = useAppStore();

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
    const timer = window.setTimeout(() => dispatch({ type: 'CLEAR_TOAST' }), 3400);
    return () => window.clearTimeout(timer);
  }, [state.toast, dispatch]);

  return (
    <div className="app-root" data-theme={state.theme}>
      <Toolbar />
      <div className="workspace-body">
        <HierarchySidebar />
        <main className="center-column">
          <CanvasViewport layout={layout} />
          <SourceDrawer />
        </main>
        <InspectorPanel />
      </div>
      <ContextMenu />
      <PerfWarningModal />
      <MetaPromptModal />
      <BridgeModal />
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
