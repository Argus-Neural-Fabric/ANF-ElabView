import { useEffect, useState } from 'react';
import {
  Cable,
  ChevronDown,
  ChevronRight,
  FileCode2,
  Layers,
  Pencil,
  Plus,
  Radio,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatPortTypeLabel,
  isCompositeType,
  makeBusKey,
  type Side,
  type SideDisplayMode,
} from '../ir/types';
import { useI18n } from '../i18n';
import { parseRuleLine } from '../state/ruleEngine';
import {
  CUSTOM_COLOR_PALETTE,
  DEFAULT_CUSTOM_BUS_COLOR,
  DEFAULT_SIGNAL_SET_COLOR,
  DEFAULT_VIRTUAL_HIER_COLOR,
  isBusRef,
  parseBusRef,
  resolveCustomBusLeafNets,
  wouldCreateBusCycle,
  type AbstractionRule,
} from '../state/viewState';
import { useAppStore } from '../state/store';

export function InspectorPanel() {
  const {
    state,
    designIndex,
    effectiveAbstractions,
    dispatch,
    highlightConnectedNets,
    selectConnectedNets,
    highlightConnectedModules,
    selectConnectedModules,
    highlightSignalSet,
    highlightCustomBus,
    jumpToSourceForModule,
  } = useAppStore();
  const { t } = useI18n();

  const [draftOverrides, setDraftOverrides] = useState<Record<string, string>>({});
  const [ruleInput, setRuleInput] = useState('');
  const [ruleKind, setRuleKind] = useState<'bus' | 'hierarchy'>('bus');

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
    dispatch({
      type: 'RE_ELABORATE',
      overrides: parsed,
      toastText: t('toast.reElaborated', { name: state.design.designName }),
    });
  };

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseRuleLine(ruleInput, ruleKind);
    if (!parsed) {
      dispatch({ type: 'SHOW_TOAST', text: t('toast.ruleInvalid'), tone: 'warn' });
      return;
    }
    const rule: AbstractionRule = {
      id: `rule_${Date.now().toString(36)}`,
      kind: parsed.kind,
      targetName: parsed.targetName,
      expression: parsed.expression,
      enabled: true,
      color: parsed.kind === 'bus' ? DEFAULT_CUSTOM_BUS_COLOR : DEFAULT_VIRTUAL_HIER_COLOR,
    };
    dispatch({
      type: 'ADD_RULE',
      rule,
      toastText: t('toast.ruleAdded', { name: rule.targetName }),
    });
    setRuleInput('');
  };

  const handleLoadExampleRules = () => {
    const isSystolic = state.activeDemoId === 'systolic-8x8';
    const rules: AbstractionRule[] = isSystolic
      ? [
          {
            id: 'ex_col0_pes',
            kind: 'hierarchy',
            targetName: 'col0_pes',
            expression: '*gen_col[0]*',
            enabled: true,
            color: '#a78bfa',
          },
          {
            id: 'ex_row0_act_bus',
            kind: 'bus',
            targetName: 'row0_act_bus',
            expression: 'top.u_array.act_r0_*',
            enabled: true,
            color: '#22d3ee',
          },
        ]
      : [
          {
            id: 'ex_ctrl_group',
            kind: 'hierarchy',
            targetName: 'ctrl_stage',
            expression: '*u_ctrl_cluster*',
            enabled: true,
            color: '#a78bfa',
          },
          {
            id: 'ex_fb_bus',
            kind: 'bus',
            targetName: 'feedback_bus',
            expression: '/ack|rsp|fb/',
            enabled: true,
            color: '#f59e0b',
          },
        ];
    dispatch({
      type: 'LOAD_EXAMPLE_RULES',
      rules,
      toastText: t('toast.examplesLoaded'),
    });
  };

  const renderSideControls = (modPath: string) => {
    const sides: Array<{ side: Side; label: string }> = [
      { side: 'input', label: 'input' },
      { side: 'output', label: 'output' },
      { side: 'param', label: 'param' },
      { side: 'inout', label: 'inout' },
    ];
    const modes: Array<{ mode: SideDisplayMode; label: string }> = [
      { mode: 'expanded', label: t('inspector.sideShow') },
      { mode: 'compressed', label: t('inspector.sideArrow') },
      { mode: 'hidden', label: t('inspector.sideHide') },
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

  const allBuses = effectiveAbstractions.customBuses;
  const allVHs = effectiveAbstractions.virtualHierarchies;
  const absCount = allVHs.length + allBuses.length + state.viewState.signalSets.length;

  return (
    <aside className="sidebar-right" style={{ width: state.panels.rightWidth }}>
      <div className="panel-header" style={{ padding: '0 6px' }}>
        <div className="insp-tabs">
          <button
            className={`insp-tab ${state.inspectorTab === 'inspect' ? 'active' : ''}`}
            onClick={() => dispatch({ type: 'SET_INSPECTOR_TAB', tab: 'inspect' })}
          >
            {t('inspector.tabInspect')}
          </button>
          <button
            className={`insp-tab ${state.inspectorTab === 'abstractions' ? 'active' : ''}`}
            onClick={() => dispatch({ type: 'SET_INSPECTOR_TAB', tab: 'abstractions' })}
          >
            {t('inspector.tabAbstractions')}
            {absCount > 0 && <span className="insp-tab-badge">{absCount}</span>}
          </button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: 10 }}>
            {multiCount > 0 ? t('inspector.selectedCount', { count: multiCount }) : ''}
          </span>
          <button
            className="icon-btn"
            onClick={() => dispatch({ type: 'SET_PANEL_LAYOUT', patch: { rightOpen: false } })}
            title={t('quick.toggleRight')}
            aria-label={t('quick.toggleRight')}
          >
            <X size={12} />
          </button>
        </div>
      </div>

      <div className="panel-scroll">
        {state.inspectorTab === 'abstractions' ? (
          <>
            {/* Quick creation actions from current selection */}
            {(state.selection.modules.length >= 2 || state.selection.nets.length >= 1) && (
              <div className="insp-section">
                <div className="btn-grid">
                  {state.selection.modules.length >= 2 && (
                    <button
                      className="chip-btn primary"
                      onClick={() =>
                        dispatch({
                          type: 'OPEN_META_PROMPT',
                          kind: 'create-hier',
                          targets: state.selection,
                        })
                      }
                    >
                      <Layers size={12} />
                      {t('abs.createHierFromSel', { count: state.selection.modules.length })}
                    </button>
                  )}
                  {state.selection.nets.length >= 2 && (
                    <button
                      className="chip-btn primary"
                      onClick={() =>
                        dispatch({
                          type: 'OPEN_META_PROMPT',
                          kind: 'create-bus',
                          targets: state.selection,
                        })
                      }
                    >
                      <Cable size={12} />
                      {t('abs.createBusFromSel', { count: state.selection.nets.length })}
                    </button>
                  )}
                  {state.selection.nets.length >= 1 && (
                    <button
                      className="chip-btn"
                      onClick={() =>
                        dispatch({
                          type: 'OPEN_META_PROMPT',
                          kind: 'add-signal-set',
                          targets: state.selection,
                        })
                      }
                    >
                      <Radio size={12} />
                      {t('abs.createSignalSetBtn', { count: state.selection.nets.length })}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Declarative Rule Engine */}
            <div className="insp-section">
              <div className="insp-title">
                <span>{t('abs.rulesTitle', { count: state.viewState.rules.length })}</span>
                <button
                  className="chip-btn"
                  style={{ height: 22, fontSize: 10.5 }}
                  onClick={handleLoadExampleRules}
                >
                  <Sparkles size={11} />
                  {t('abs.ruleLoadExamples')}
                </button>
              </div>
              <form onSubmit={handleAddRule} style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
                <input
                  className="text-input"
                  style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}
                  placeholder={t('abs.rulePlaceholder')}
                  value={ruleInput}
                  onChange={(e) => setRuleInput(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 5 }}>
                  <div className="seg-group" style={{ gridTemplateColumns: '1fr 1fr', flex: 1 }}>
                    <button
                      type="button"
                      className={`seg-btn ${ruleKind === 'bus' ? 'active' : ''}`}
                      onClick={() => setRuleKind('bus')}
                    >
                      {t('abs.ruleKindBus')}
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${ruleKind === 'hierarchy' ? 'active' : ''}`}
                      onClick={() => setRuleKind('hierarchy')}
                    >
                      {t('abs.ruleKindHier')}
                    </button>
                  </div>
                  <button type="submit" className="chip-btn primary" style={{ height: 26 }}>
                    <Plus size={12} />
                    {t('abs.ruleAdd')}
                  </button>
                </div>
              </form>

              {state.viewState.rules.length === 0 ? (
                <div className="insp-label">{t('abs.ruleEmpty')}</div>
              ) : (
                state.viewState.rules.map((r) => {
                  const hits = effectiveAbstractions.matchCountByRuleId[r.id] ?? 0;
                  return (
                    <div key={r.id} className="abs-card">
                      <div className="abs-card-row">
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={r.enabled}
                            onChange={() => dispatch({ type: 'TOGGLE_RULE', id: r.id })}
                          />
                          <span className="abs-name" title={`${r.targetName} = ${r.expression}`}>
                            {r.targetName}
                          </span>
                        </label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <span className="brand-tag">{t('abs.ruleMatches', { count: hits })}</span>
                          <button
                            className="icon-btn"
                            onClick={() => dispatch({ type: 'DELETE_RULE', id: r.id })}
                            aria-label={t('abs.deleteAria')}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                      <div className="abs-expr">
                        {r.kind === 'bus' ? 'bus' : 'hier'}: {r.expression}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Virtual Hierarchies */}
            <div className="insp-section">
              <div className="insp-title">
                <span>{t('abs.virtualHierTitle', { count: allVHs.length })}</span>
              </div>
              {allVHs.length === 0 ? (
                <div className="insp-label">{t('abs.virtualHierEmpty')}</div>
              ) : (
                allVHs.map((vh) => (
                  <div key={vh.id} className="abs-card">
                    <div className="abs-card-row">
                      <button
                        className="abs-link-btn"
                        onClick={() => {
                          dispatch({
                            type: 'SET_HIGHLIGHT',
                            modules: vh.memberPaths,
                            nets: [],
                            label: t('highlight.virtualHier', { name: vh.name }),
                          });
                        }}
                      >
                        <span
                          className="color-dot"
                          style={{ background: vh.color ?? DEFAULT_VIRTUAL_HIER_COLOR }}
                        />
                        <span className="abs-name">{vh.name}</span>
                      </button>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        {vh.fromRuleId && <span className="brand-tag">{t('abs.ruleBadge')}</span>}
                        <span className="abs-meta">{t('abs.membersCount', { count: vh.memberPaths.length })}</span>
                        {!vh.fromRuleId && (
                          <>
                            <button
                              className="icon-btn"
                              onClick={() =>
                                dispatch({
                                  type: 'OPEN_META_PROMPT',
                                  kind: 'rename-hier',
                                  targets: { modules: [], nets: [] },
                                  targetId: vh.id,
                                })
                              }
                              aria-label={t('abs.renameAria')}
                              title={t('abs.renameAria')}
                            >
                              <Pencil size={11} />
                            </button>
                            <button
                              className="icon-btn"
                              onClick={() => dispatch({ type: 'DELETE_VIRTUAL_HIER', id: vh.id })}
                              aria-label={t('abs.deleteAria')}
                            >
                              <Trash2 size={12} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    {!vh.fromRuleId && (
                      <div className="swatch-row" style={{ marginTop: 5, gap: 4 }}>
                        {CUSTOM_COLOR_PALETTE.slice(0, 6).map((hex) => (
                          <button
                            key={hex}
                            className={`swatch-btn ${vh.color === hex ? 'active' : ''}`}
                            style={{ background: hex, width: 14, height: 14 }}
                            onClick={() =>
                              dispatch({ type: 'UPDATE_VIRTUAL_HIER_COLOR', id: vh.id, color: hex })
                            }
                            aria-label={t('abs.colorAria')}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Custom Nested Buses */}
            <div className="insp-section">
              <div className="insp-title">
                <span>{t('abs.customBusTitle', { count: allBuses.length })}</span>
              </div>
              {allBuses.length === 0 ? (
                <div className="insp-label">{t('abs.customBusEmpty')}</div>
              ) : (
                allBuses.map((bus) => {
                  const leafCount = resolveCustomBusLeafNets(bus.id, allBuses).length;
                  const nestedChildren = bus.memberIds.filter(isBusRef).map(parseBusRef);
                  const nestCandidates = allBuses.filter(
                    (cand) =>
                      !cand.fromRuleId &&
                      !bus.fromRuleId &&
                      cand.id !== bus.id &&
                      !wouldCreateBusCycle(cand.id, bus.id, allBuses)
                  );
                  return (
                    <div key={bus.id} className="abs-card">
                      <div className="abs-card-row">
                        <button
                          className="abs-link-btn"
                          onClick={() => highlightCustomBus(bus.id)}
                        >
                          {bus.collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                          <span
                            className="color-dot"
                            style={{ background: bus.color ?? DEFAULT_CUSTOM_BUS_COLOR }}
                          />
                          <span className="abs-name">{bus.name}</span>
                        </button>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <button
                            className="chip-btn"
                            style={{ height: 21, fontSize: 10, padding: '0 6px' }}
                            onClick={() =>
                              dispatch({
                                type: 'TOGGLE_CUSTOM_BUS_COLLAPSED',
                                id: bus.id,
                                isRuleBus: Boolean(bus.fromRuleId),
                                ruleId: bus.fromRuleId,
                                ruleName: bus.name,
                                memberIds: bus.memberIds,
                              })
                            }
                          >
                            {bus.collapsed ? t('inspector.expand') : t('inspector.collapse')}
                          </button>
                          {!bus.fromRuleId && (
                            <button
                              className="icon-btn"
                              onClick={() => dispatch({ type: 'DELETE_CUSTOM_BUS', id: bus.id })}
                              aria-label={t('abs.deleteAria')}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="abs-expr" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                        <span>
                          {t('abs.membersCount', { count: leafCount })}
                          {nestedChildren.length > 0 && ` · ${t('abs.nestedCount', { count: nestedChildren.length })}`}
                          {bus.fromRuleId && ` · ${t('abs.ruleBadge')}`}
                        </span>
                        {nestCandidates.length > 0 && (
                          <select
                            className="mini-select"
                            defaultValue=""
                            onChange={(e) => {
                              if (e.target.value) {
                                dispatch({
                                  type: 'NEST_CUSTOM_BUS',
                                  childBusId: bus.id,
                                  parentBusId: e.target.value,
                                });
                                e.target.value = '';
                              }
                            }}
                          >
                            <option value="">{t('abs.nestIntoPlaceholder')}</option>
                            {nestCandidates.map((cand) => (
                              <option key={cand.id} value={cand.id}>
                                {cand.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Signal Sets */}
            <div className="insp-section">
              <div className="insp-title">
                <span>{t('abs.signalSetsTitle', { count: state.viewState.signalSets.length })}</span>
              </div>
              {state.viewState.signalSets.length === 0 ? (
                <div className="insp-label">{t('abs.signalSetsEmpty')}</div>
              ) : (
                state.viewState.signalSets.map((ss) => (
                  <div key={ss.id} className="abs-card">
                    <div className="abs-card-row">
                      <button
                        className="abs-link-btn"
                        onClick={() => highlightSignalSet(ss.netPaths, ss.name)}
                      >
                        <span
                          className="color-dot"
                          style={{ background: ss.color ?? DEFAULT_SIGNAL_SET_COLOR }}
                        />
                        <span className="abs-name">{ss.name}</span>
                      </button>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span className="abs-meta">{t('abs.membersCount', { count: ss.netPaths.length })}</span>
                        <button
                          className="icon-btn"
                          onClick={() => dispatch({ type: 'DELETE_SIGNAL_SET', id: ss.id })}
                          aria-label={t('abs.deleteAria')}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        ) : (
          <>
            {/* Multi-selection summary */}
            {multiCount > 1 && (
              <div className="insp-section">
                <div className="insp-title">{t('inspector.multiSelection', { count: multiCount })}</div>
                <div className="insp-kv">
                  <span className="insp-label">
                    {t('inspector.multiSelectionDesc', {
                      modules: state.selection.modules.length,
                      nets: state.selection.nets.length,
                    })}
                  </span>
                </div>
                <div className="btn-grid">
                  <button
                    className="chip-btn"
                    onClick={() => dispatch({ type: 'OPEN_META_PROMPT', kind: 'alias', targets: state.selection })}
                  >
                    {t('inspector.setAliasBtn')}
                  </button>
                  <button
                    className="chip-btn"
                    onClick={() => dispatch({ type: 'OPEN_META_PROMPT', kind: 'color', targets: state.selection })}
                  >
                    {t('inspector.setColorBtn')}
                  </button>
                  {state.selection.modules.length >= 2 && (
                    <button
                      className="chip-btn primary"
                      onClick={() =>
                        dispatch({
                          type: 'OPEN_META_PROMPT',
                          kind: 'create-hier',
                          targets: state.selection,
                        })
                      }
                    >
                      <Layers size={12} />
                      {t('abs.createHierFromSel', { count: state.selection.modules.length })}
                    </button>
                  )}
                  {state.selection.nets.length >= 2 && (
                    <button
                      className="chip-btn primary"
                      onClick={() =>
                        dispatch({
                          type: 'OPEN_META_PROMPT',
                          kind: 'create-bus',
                          targets: state.selection,
                        })
                      }
                    >
                      <Cable size={12} />
                      {t('abs.createBusFromSel', { count: state.selection.nets.length })}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Single Module Inspector */}
            {selectedMod && (
              <>
                <div className="insp-section">
                  <div className="insp-title">
                    <span>{t('inspector.module')}</span>
                    {selectedMod.sourceLoc && (
                      <button
                        className="chip-btn"
                        style={{ height: 22, fontSize: 10.5 }}
                        onClick={() => jumpToSourceForModule(selectedMod.path)}
                      >
                        <FileCode2 size={11} />
                        {t('inspector.sourceBtn')}
                      </button>
                    )}
                  </div>

                  <div className="insp-kv">
                    <span className="insp-label">{t('inspector.instancePath')}</span>
                    <div className="insp-path">{selectedMod.path}</div>
                  </div>

                  <div className="insp-kv">
                    <span className="insp-label">{t('inspector.moduleType')}</span>
                    <div className="insp-path">{selectedMod.moduleName}</div>
                  </div>

                  <div className="insp-kv">
                    <span className="insp-label">{t('inspector.aliasLabel')}</span>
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
                    <span className="insp-label">{t('inspector.customColorLabel')}</span>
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
                        title={t('inspector.resetColorTitle')}
                        onClick={() =>
                          dispatch({ type: 'SET_COLOR', modules: [selectedMod.path], nets: [], color: null })
                        }
                      >
                        <RotateCcw size={11} />
                      </button>
                    </div>
                  </div>
                </div>

                {selectedMod.params.length > 0 && (
                  <div className="insp-section">
                    <div className="insp-title">
                      <span>{t('inspector.parameters', { count: selectedMod.params.length })}</span>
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
                        {t('inspector.applyReElaborate')}
                      </button>
                    )}
                  </div>
                )}

                <div className="insp-section">
                  <div className="insp-title">{t('inspector.sideModes')}</div>
                  {renderSideControls(selectedMod.path)}
                </div>

                {selectedMod.ports.some((p) => isCompositeType(p.type)) && (
                  <div className="insp-section">
                    <div className="insp-title">{t('inspector.compositeBusPorts')}</div>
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
                              {expanded ? t('inspector.collapse') : t('inspector.expand')}
                            </button>
                          </div>
                        );
                      })}
                  </div>
                )}

                <div className="insp-section">
                  <div className="insp-title">{t('inspector.connectedNets')}</div>
                  <div className="btn-grid">
                    <button className="chip-btn" onClick={() => highlightConnectedNets([selectedMod.path], 'all')}>
                      {t('inspector.hlAll')}
                    </button>
                    <button className="chip-btn" onClick={() => selectConnectedNets([selectedMod.path])}>
                      {t('inspector.selectAll')}
                    </button>
                    <button className="chip-btn" onClick={() => highlightConnectedNets([selectedMod.path], 'input')}>
                      {t('inspector.hlInput')}
                    </button>
                    <button className="chip-btn" onClick={() => highlightConnectedNets([selectedMod.path], 'output')}>
                      {t('inspector.hlOutput')}
                    </button>
                    <button className="chip-btn" onClick={() => highlightConnectedNets([selectedMod.path], 'param')}>
                      {t('inspector.hlParam')}
                    </button>
                    <button className="chip-btn" onClick={() => highlightConnectedNets([selectedMod.path], 'inout')}>
                      {t('inspector.hlInout')}
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* Single Net Inspector */}
            {selectedNet && (
              <>
                <div className="insp-section">
                  <div className="insp-title">{t('inspector.netTitle')}</div>
                  <div className="insp-kv">
                    <span className="insp-label">{t('inspector.netPath')}</span>
                    <div className="insp-path">{selectedNet.path}</div>
                  </div>
                  <div className="insp-kv">
                    <span className="insp-label">{t('inspector.widthType')}</span>
                    <div className="insp-path">
                      {t('inspector.bitUnit', { width: selectedNet.bitWidth })}
                      {selectedNet.typeName ? ` · ${selectedNet.typeName}` : ''}
                    </div>
                  </div>
                  <div className="insp-kv">
                    <span className="insp-label">{t('inspector.aliasLabel')}</span>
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
                        <Cable size={12} /> {t('inspector.restoreWire')}
                      </>
                    ) : (
                      <>
                        <Radio size={12} /> {t('inspector.convertTerminal')}
                      </>
                    )}
                  </button>
                </div>

                <div className="insp-section">
                  <div className="insp-title">
                    {t('inspector.connectedModules', { count: selectedNet.endpoints.length })}
                  </div>
                  <div className="btn-grid" style={{ marginBottom: 8 }}>
                    <button className="chip-btn" onClick={() => highlightConnectedModules([selectedNet.path])}>
                      {t('inspector.hlModules')}
                    </button>
                    <button className="chip-btn" onClick={() => selectConnectedModules([selectedNet.path])}>
                      {t('inspector.selectModules')}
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
                  <div className="insp-title">{t('inspector.designSummary')}</div>
                  <div className="stat-grid">
                    <div className="stat-card">
                      <div className="stat-val">{designIndex.allModulePaths.length}</div>
                      <div className="stat-lbl">{t('inspector.statInstances')}</div>
                    </div>
                    <div className="stat-card">
                      <div className="stat-val">{designIndex.netByPath.size}</div>
                      <div className="stat-lbl">{t('inspector.statNets')}</div>
                    </div>
                    <div className="stat-card">
                      <div className="stat-val">{Object.keys(state.viewState.terminalizedNets).length}</div>
                      <div className="stat-lbl">{t('inspector.statTerminals')}</div>
                    </div>
                    <div className="stat-card">
                      <div className="stat-val">{Object.keys(state.viewState.expandedBusPaths).length}</div>
                      <div className="stat-lbl">{t('inspector.statExpandedBuses')}</div>
                    </div>
                  </div>
                </div>

                {state.design.root.params.some((p) => p.editable) && state.activeDemoId && (
                  <div className="insp-section">
                    <div className="insp-title">{t('inspector.topParamOverrides')}</div>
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
                      {t('inspector.applyReElaborate')}
                    </button>
                  </div>
                )}

                <div className="insp-section">
                  <div className="insp-title">{t('inspector.activeTerminals')}</div>
                  {Object.keys(state.viewState.terminalizedNets).length === 0 ? (
                    <div className="insp-label">{t('inspector.noTerminals')}</div>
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
                        title={t('inspector.terminalItemTitle')}
                      >
                        <span>{state.viewState.aliases[np] || np}</span>
                        <span style={{ color: 'var(--warn)' }}>{t('inspector.restore')}</span>
                      </button>
                    ))
                  )}
                </div>

                <div className="insp-section">
                  <div className="insp-title">{t('inspector.ideJump')}</div>
                  <div className="insp-kv">
                    <span className="insp-label">{t('inspector.workspaceRoot')}</span>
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
                    <span className="insp-label">{t('inspector.uriTemplate')}</span>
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
          </>
        )}
      </div>
    </aside>
  );
}
