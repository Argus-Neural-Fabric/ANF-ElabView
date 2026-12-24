import { useEffect, useState } from 'react';
import { Cable, FileCode2, Radio, RotateCcw, Sparkles } from 'lucide-react';
import { formatPortTypeLabel, isCompositeType, makeBusKey, type Side, type SideDisplayMode } from '../ir/types';
import { CUSTOM_COLOR_PALETTE } from '../state/viewState';
import { useAppStore } from '../state/store';

export function InspectorPanel() {
  const {
    state,
    designIndex,
    dispatch,
    highlightConnectedNets,
    selectConnectedNets,
    highlightConnectedModules,
    selectConnectedModules,
    jumpToSourceForModule,
  } = useAppStore();

  const [draftOverrides, setDraftOverrides] = useState<Record<string, string>>({});

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const [k, v] of Object.entries(state.design.parameterOverrides)) {
      next[k] = String(v);
    }
    setDraftOverrides(next);
  }, [state.design.designName, state.design.parameterOverrides]);

  const selectedMod =
    state.selection.modules.length === 1
      ? designIndex.moduleByPath.get(state.selection.modules[0]) ?? null
      : null;

  const selectedNet =
    state.selection.modules.length === 0 && state.selection.nets.length === 1
      ? designIndex.allNetByPath.get(state.selection.nets[0]) ?? null
      : null;

  const multiCount = state.selection.modules.length + state.selection.nets.length;

  const applyParamOverrides = () => {
    const parsed: Record<string, number | string> = {};
    for (const [k, v] of Object.entries(draftOverrides)) {
      const num = Number(v);
      parsed[k] = v.trim() !== '' && Number.isFinite(num) ? num : v;
    }
    dispatch({ type: 'RE_ELABORATE', overrides: parsed });
  };

  const renderSideControls = (modPath: string) => {
    const sides: Array<{ side: Side; label: string }> = [
      { side: 'input', label: 'input' },
      { side: 'output', label: 'output' },
      { side: 'param', label: 'param' },
      { side: 'inout', label: 'inout' },
    ];
    const modes: Array<{ mode: SideDisplayMode; label: string }> = [
      { mode: 'expanded', label: 'Show' },
      { mode: 'compressed', label: 'Arrow' },
      { mode: 'hidden', label: 'Hide' },
    ];

    return sides.map(({ side, label }) => {
      const current =
        state.viewState.sideModes[modPath]?.[side] ??
        (side === 'param' && !state.viewState.showParamWiring ? 'hidden' : 'expanded');
      return (
        <div key={side} className="seg-row">
          <span className="seg-label">{label}</span>
          <div className="seg-group">
            {modes.map(({ mode, label: mLabel }) => (
              <button
                key={mode}
                className={`seg-btn ${current === mode ? 'active' : ''}`}
                onClick={() => dispatch({ type: 'SET_SIDE_MODE', paths: [modPath], side, mode })}
              >
                {mLabel}
              </button>
            ))}
          </div>
        </div>
      );
    });
  };

  return (
    <aside className="sidebar-right">
      <div className="panel-header">
        <span>Inspector</span>
        <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
          {multiCount > 0 ? `${multiCount} sel` : 'Overview'}
        </span>
      </div>

      <div className="panel-scroll">
        {/* Multi-selection summary */}
        {multiCount > 1 && (
          <div className="insp-section">
            <div className="insp-title">Multi-Selection ({multiCount})</div>
            <div className="insp-kv">
              <span className="insp-label">
                {state.selection.modules.length} module(s), {state.selection.nets.length} net(s).
                Right-click canvas for intersected common actions.
              </span>
            </div>
            <div className="btn-grid">
              <button
                className="chip-btn"
                onClick={() => dispatch({ type: 'OPEN_META_PROMPT', kind: 'alias', targets: state.selection })}
              >
                Set Alias…
              </button>
              <button
                className="chip-btn"
                onClick={() => dispatch({ type: 'OPEN_META_PROMPT', kind: 'color', targets: state.selection })}
              >
                Set Color…
              </button>
            </div>
          </div>
        )}

        {/* Single Module Inspector */}
        {selectedMod && (
          <>
            <div className="insp-section">
              <div className="insp-title">
                <span>Module</span>
                {selectedMod.sourceLoc && (
                  <button
                    className="chip-btn"
                    style={{ height: 22, fontSize: 10.5 }}
                    onClick={() => jumpToSourceForModule(selectedMod.path)}
                  >
                    <FileCode2 size={11} />
                    Source
                  </button>
                )}
              </div>

              <div className="insp-kv">
                <span className="insp-label">Instance Path</span>
                <div className="insp-path">{selectedMod.path}</div>
              </div>

              <div className="insp-kv">
                <span className="insp-label">Module Type</span>
                <div className="insp-path">{selectedMod.moduleName}</div>
              </div>

              <div className="insp-kv">
                <span className="insp-label">Alias (display name)</span>
                <input
                  className="text-input"
                  placeholder={selectedMod.name}
                  value={state.viewState.aliases[selectedMod.path] ?? ''}
                  onChange={(e) =>
                    dispatch({
                      type: 'SET_ALIAS',
                      modules: [selectedMod.path],
                      nets: [],
                      alias: e.target.value,
                    })
                  }
                />
              </div>

              <div className="insp-kv">
                <span className="insp-label">Custom Accent Color</span>
                <div className="swatch-row">
                  {CUSTOM_COLOR_PALETTE.map((hex) => (
                    <button
                      key={hex}
                      className={`swatch-btn ${state.viewState.customColors[selectedMod.path] === hex ? 'active' : ''}`}
                      style={{ background: hex }}
                      onClick={() =>
                        dispatch({
                          type: 'SET_COLOR',
                          modules: [selectedMod.path],
                          nets: [],
                          color: hex,
                        })
                      }
                      aria-label={`Set color ${hex}`}
                    />
                  ))}
                  <button
                    className="chip-btn"
                    style={{ height: 22, width: 28, padding: 0 }}
                    title="Reset color"
                    onClick={() =>
                      dispatch({ type: 'SET_COLOR', modules: [selectedMod.path], nets: [], color: null })
                    }
                  >
                    <RotateCcw size={11} />
                  </button>
                </div>
              </div>
            </div>

            {/* Editable Parameter Overrides */}
            {selectedMod.params.length > 0 && (
              <div className="insp-section">
                <div className="insp-title">
                  <span>Parameters ({selectedMod.params.length})</span>
                </div>
                {selectedMod.params.map((p) => {
                  const canEdit = Boolean(p.editable && state.activeDemoId);
                  return (
                    <div key={p.name} className="param-row">
                      <div>
                        <div className="param-name">
                          {p.name}
                          {p.overridden && <span style={{ color: 'var(--warn)' }}> *</span>}
                        </div>
                        {p.description && <div className="param-desc">{p.description}</div>}
                      </div>
                      {canEdit ? (
                        <input
                          className="num-input"
                          type="number"
                          min={p.min}
                          max={p.max}
                          step={p.step ?? 1}
                          value={draftOverrides[p.name] ?? String(p.value)}
                          onChange={(e) =>
                            setDraftOverrides((prev) => ({ ...prev, [p.name]: e.target.value }))
                          }
                        />
                      ) : (
                        <div className="insp-path" style={{ textAlign: 'right' }}>
                          {String(p.value)}
                        </div>
                      )}
                    </div>
                  );
                })}
                {selectedMod.params.some((p) => p.editable) && state.activeDemoId && (
                  <button className="chip-btn primary" style={{ width: '100%', marginTop: 6 }} onClick={applyParamOverrides}>
                    <Sparkles size={12} />
                    Apply &amp; Re-Elaborate
                  </button>
                )}
              </div>
            )}

            {/* Four-Side Signal Controls */}
            <div className="insp-section">
              <div className="insp-title">Side Signal Modes</div>
              {renderSideControls(selectedMod.path)}
            </div>

            {/* Composite Bus Ports (interface / struct packed) */}
            {selectedMod.ports.some((p) => isCompositeType(p.type)) && (
              <div className="insp-section">
                <div className="insp-title">Composite Bus Ports</div>
                {selectedMod.ports
                  .filter((p) => isCompositeType(p.type))
                  .map((p) => {
                    const key = makeBusKey(selectedMod.path, p.name);
                    const expanded = Boolean(state.viewState.expandedBusPaths[key]);
                    return (
                      <div key={p.name} className="bus-row">
                        <div className="bus-row-info">
                          <div className="bus-row-name">{p.name}</div>
                          <div className="bus-row-type">
                            {formatPortTypeLabel(p.type)} ({p.type.width}b)
                          </div>
                        </div>
                        <button
                          className="chip-btn"
                          style={{ height: 24, fontSize: 10.5 }}
                          onClick={() => dispatch({ type: 'TOGGLE_BUS', busKey: key })}
                        >
                          {expanded ? 'Collapse' : 'Expand'}
                        </button>
                      </div>
                    );
                  })}
              </div>
            )}

            {/* Decoupled Highlight / Select Net Actions */}
            <div className="insp-section">
              <div className="insp-title">Connected Nets</div>
              <div className="btn-grid">
                <button className="chip-btn" onClick={() => highlightConnectedNets([selectedMod.path], 'all')}>
                  HL All
                </button>
                <button className="chip-btn" onClick={() => selectConnectedNets([selectedMod.path])}>
                  Select All
                </button>
                <button className="chip-btn" onClick={() => highlightConnectedNets([selectedMod.path], 'input')}>
                  HL Input
                </button>
                <button className="chip-btn" onClick={() => highlightConnectedNets([selectedMod.path], 'output')}>
                  HL Output
                </button>
                <button className="chip-btn" onClick={() => highlightConnectedNets([selectedMod.path], 'param')}>
                  HL Param
                </button>
                <button className="chip-btn" onClick={() => highlightConnectedNets([selectedMod.path], 'inout')}>
                  HL Inout
                </button>
              </div>
            </div>
          </>
        )}

        {/* Single Net Inspector */}
        {selectedNet && (
          <>
            <div className="insp-section">
              <div className="insp-title">Net / Signal</div>
              <div className="insp-kv">
                <span className="insp-label">Net Path</span>
                <div className="insp-path">{selectedNet.path}</div>
              </div>
              <div className="insp-kv">
                <span className="insp-label">Width / Type</span>
                <div className="insp-path">
                  {selectedNet.bitWidth} bit{selectedNet.typeName ? ` · ${selectedNet.typeName}` : ''}
                </div>
              </div>
              <div className="insp-kv">
                <span className="insp-label">Alias</span>
                <input
                  className="text-input"
                  placeholder={selectedNet.name}
                  value={state.viewState.aliases[selectedNet.path] ?? ''}
                  onChange={(e) =>
                    dispatch({
                      type: 'SET_ALIAS',
                      modules: [],
                      nets: [selectedNet.path],
                      alias: e.target.value,
                    })
                  }
                />
              </div>

              <button
                className="chip-btn primary"
                style={{ width: '100%', marginTop: 6 }}
                onClick={() => dispatch({ type: 'TOGGLE_TERMINAL', netPaths: [selectedNet.path] })}
              >
                {state.viewState.terminalizedNets[selectedNet.path] ? (
                  <>
                    <Cable size={12} /> Restore Physical Wire
                  </>
                ) : (
                  <>
                    <Radio size={12} /> Convert to Virtual Terminal
                  </>
                )}
              </button>
            </div>

            <div className="insp-section">
              <div className="insp-title">Connected Modules ({selectedNet.endpoints.length})</div>
              <div className="btn-grid" style={{ marginBottom: 8 }}>
                <button className="chip-btn" onClick={() => highlightConnectedModules([selectedNet.path])}>
                  HL Modules
                </button>
                <button className="chip-btn" onClick={() => selectConnectedModules([selectedNet.path])}>
                  Select Modules
                </button>
              </div>
              {selectedNet.endpoints.map((ep, idx) => (
                <button
                  key={`${ep.modulePath}-${ep.portName}-${idx}`}
                  className="list-item-btn"
                  onClick={() => {
                    dispatch({ type: 'SELECT_MODULE', path: ep.modulePath, additive: false });
                    dispatch({ type: 'REQUEST_FOCUS_MODULE', path: ep.modulePath });
                  }}
                >
                  <span>{ep.modulePath}</span>
                  <span style={{ color: 'var(--text-muted)' }}>
                    .{ep.portName}
                    {ep.fieldPath ? `.${ep.fieldPath}` : ''}
                  </span>
                </button>
              ))}
            </div>
          </>
        )}

        {/* Overview when nothing is selected */}
        {!selectedMod && !selectedNet && multiCount === 0 && (
          <>
            <div className="insp-section">
              <div className="insp-title">Design Summary</div>
              <div className="stat-grid">
                <div className="stat-card">
                  <div className="stat-val">{designIndex.allModulePaths.length}</div>
                  <div className="stat-lbl">Instances</div>
                </div>
                <div className="stat-card">
                  <div className="stat-val">{designIndex.netByPath.size}</div>
                  <div className="stat-lbl">Nets / Buses</div>
                </div>
                <div className="stat-card">
                  <div className="stat-val">{Object.keys(state.viewState.terminalizedNets).length}</div>
                  <div className="stat-lbl">Terminals</div>
                </div>
                <div className="stat-card">
                  <div className="stat-val">{Object.keys(state.viewState.expandedBusPaths).length}</div>
                  <div className="stat-lbl">Expanded Buses</div>
                </div>
              </div>
            </div>

            {state.design.root.params.some((p) => p.editable) && state.activeDemoId && (
              <div className="insp-section">
                <div className="insp-title">Top Parameter Overrides</div>
                {state.design.root.params
                  .filter((p) => p.editable)
                  .map((p) => (
                    <div key={p.name} className="param-row">
                      <div>
                        <div className="param-name">{p.name}</div>
                        {p.description && <div className="param-desc">{p.description}</div>}
                      </div>
                      <input
                        className="num-input"
                        type="number"
                        min={p.min}
                        max={p.max}
                        step={p.step ?? 1}
                        value={draftOverrides[p.name] ?? String(p.value)}
                        onChange={(e) =>
                          setDraftOverrides((prev) => ({ ...prev, [p.name]: e.target.value }))
                        }
                      />
                    </div>
                  ))}
                <button className="chip-btn primary" style={{ width: '100%', marginTop: 6 }} onClick={applyParamOverrides}>
                  <Sparkles size={12} />
                  Apply &amp; Re-Elaborate
                </button>
              </div>
            )}

            <div className="insp-section">
              <div className="insp-title">Active Virtual Terminals</div>
              {Object.keys(state.viewState.terminalizedNets).length === 0 ? (
                <div className="insp-label">None. Right-click any wire to terminalize it.</div>
              ) : (
                Object.keys(state.viewState.terminalizedNets).map((np) => (
                  <button
                    key={np}
                    className="list-item-btn"
                    onMouseEnter={() =>
                      dispatch({ type: 'SET_HOVER', hover: { kind: 'terminal', netPath: np } })
                    }
                    onMouseLeave={() => dispatch({ type: 'SET_HOVER', hover: { kind: null } })}
                    onClick={() => dispatch({ type: 'TOGGLE_TERMINAL', netPaths: [np], force: false })}
                    title="Hover to cross-highlight · Click to restore physical wire"
                  >
                    <span>{state.viewState.aliases[np] || np}</span>
                    <span style={{ color: 'var(--warn)' }}>Restore</span>
                  </button>
                ))
              )}
            </div>

            <div className="insp-section">
              <div className="insp-title">IDE Source Jump</div>
              <div className="insp-kv">
                <span className="insp-label">Workspace Root (for vscode:// links)</span>
                <input
                  className="text-input"
                  placeholder="D:/path/to/rtl"
                  value={state.viewState.workspaceRootPath}
                  onChange={(e) =>
                    dispatch({
                      type: 'SET_IDE_CONFIG',
                      uriTemplate: state.viewState.ideUriTemplate,
                      workspaceRoot: e.target.value,
                    })
                  }
                />
              </div>
              <div className="insp-kv">
                <span className="insp-label">URI Template</span>
                <input
                  className="text-input"
                  value={state.viewState.ideUriTemplate}
                  onChange={(e) =>
                    dispatch({
                      type: 'SET_IDE_CONFIG',
                      uriTemplate: e.target.value,
                      workspaceRoot: state.viewState.workspaceRootPath,
                    })
                  }
                />
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
