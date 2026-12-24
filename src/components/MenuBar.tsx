import { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { DEMO_REGISTRY } from '../demos';
import { useI18n } from '../i18n';
import { exportIRJson, parseIRJsonText } from '../ir/bridgeClient';
import { exportSnapshot, type AbstractionRule } from '../state/viewState';
import { useAppStore } from '../state/store';

function triggerJsonDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

type MenuKey = 'file' | 'edit' | 'view' | 'design' | 'help';

export function MenuBar() {
  const { state, designIndex, dispatch, importSnapshotObject, requestExpandAll } = useAppStore();
  const { locale, setLocale, locales, t } = useI18n();
  const [openMenu, setOpenMenu] = useState<MenuKey | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const irFileRef = useRef<HTMLInputElement>(null);
  const snapFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!openMenu) return;
    const onDown = (e: PointerEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  const clkRstNetPaths = state.design.nets.filter((n) => n.isClockOrReset).map((n) => n.path);

  const closeAnd = (fn: () => void) => {
    setOpenMenu(null);
    fn();
  };

  const handleImportIR = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const res = parseIRJsonText(text);
    if (!res.ok) {
      dispatch({ type: 'SHOW_TOAST', text: t('toast.invalidIr', { error: res.errors[0] }), tone: 'warn' });
      return;
    }
    dispatch({
      type: 'LOAD_DESIGN',
      design: res.design,
      demoId: null,
      toastText: t('toast.loadedIr', { name: res.design.designName }),
    });
  };

  const handleImportSnapshot = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    try {
      importSnapshotObject(JSON.parse(text));
    } catch (err) {
      dispatch({
        type: 'SHOW_TOAST',
        text: t('toast.invalidSnap', { error: err instanceof Error ? err.message : String(err) }),
        tone: 'warn',
      });
    }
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
            color: '#d98a26',
          },
        ];
    dispatch({ type: 'SET_INSPECTOR_TAB', tab: 'abstractions' });
    dispatch({ type: 'SET_PANEL_LAYOUT', patch: { rightOpen: true } });
    dispatch({ type: 'LOAD_EXAMPLE_RULES', rules, toastText: t('toast.examplesLoaded') });
  };

  const menus: Array<{ key: MenuKey; label: string }> = [
    { key: 'file', label: t('menu.file') },
    { key: 'edit', label: t('menu.edit') },
    { key: 'view', label: t('menu.view') },
    { key: 'design', label: t('menu.design') },
    { key: 'help', label: t('menu.help') },
  ];

  const anyPanelOpen = state.panels.leftOpen || state.panels.rightOpen || state.panels.bottomOpen;

  return (
    <nav ref={barRef} className="menubar" role="menubar">
      <div className="menubar-brand">
        <span className="brand-title">ANF-ElabView</span>
      </div>

      <div className="menubar-items">
        {menus.map(({ key, label }) => {
          const isOpen = openMenu === key;
          return (
            <div key={key} className="menu-anchor">
              <button
                className={`menu-trigger ${isOpen ? 'open' : ''}`}
                onClick={() => setOpenMenu(isOpen ? null : key)}
                onMouseEnter={() => {
                  if (openMenu && openMenu !== key) setOpenMenu(key);
                }}
                role="menuitem"
                aria-expanded={isOpen}
              >
                {label}
              </button>

              {isOpen && (
                <div className="menu-dropdown" role="menu">
                  {key === 'file' && (
                    <>
                      <div className="menu-section-label">{t('menu.file.demos')}</div>
                      {DEMO_REGISTRY.map((d) => (
                        <button
                          key={d.id}
                          className="menu-item"
                          onClick={() =>
                            closeAnd(() =>
                              dispatch({
                                type: 'LOAD_DEMO',
                                demoId: d.id,
                                toastText: t('toast.loadedDemo', { name: d.label }),
                              })
                            )
                          }
                        >
                          <span className="menu-check">
                            {state.activeDemoId === d.id && <Check size={12} />}
                          </span>
                          <span className="menu-text">{d.label}</span>
                        </button>
                      ))}
                      <div className="menu-sep" />
                      <button className="menu-item" onClick={() => closeAnd(() => irFileRef.current?.click())}>
                        <span className="menu-check" />
                        <span className="menu-text">{t('menu.file.importIr')}</span>
                      </button>
                      <button
                        className="menu-item"
                        onClick={() =>
                          closeAnd(() => {
                            const slug = state.design.topPath.replace(/[^a-zA-Z0-9_-]/g, '_');
                            triggerJsonDownload(`${slug}.design-ir.json`, exportIRJson(state.design));
                            dispatch({ type: 'SHOW_TOAST', text: t('toast.irExported'), tone: 'success' });
                          })
                        }
                      >
                        <span className="menu-check" />
                        <span className="menu-text">{t('menu.file.exportIr')}</span>
                      </button>
                      <div className="menu-sep" />
                      <button className="menu-item" onClick={() => closeAnd(() => snapFileRef.current?.click())}>
                        <span className="menu-check" />
                        <span className="menu-text">{t('menu.file.importSnap')}</span>
                      </button>
                      <button
                        className="menu-item"
                        onClick={() =>
                          closeAnd(() => {
                            const snap = exportSnapshot(
                              state.viewState,
                              state.design.designName,
                              state.design.topPath
                            );
                            const slug = state.design.topPath.replace(/[^a-zA-Z0-9_-]/g, '_');
                            triggerJsonDownload(
                              `${slug}.elabview-snapshot.json`,
                              JSON.stringify(snap, null, 2)
                            );
                            dispatch({ type: 'SHOW_TOAST', text: t('toast.snapExported'), tone: 'success' });
                          })
                        }
                      >
                        <span className="menu-check" />
                        <span className="menu-text">{t('menu.file.exportSnap')}</span>
                      </button>
                      <div className="menu-sep" />
                      <button
                        className="menu-item"
                        onClick={() => closeAnd(() => dispatch({ type: 'SET_BRIDGE_MODAL', open: true }))}
                      >
                        <span className="menu-check" />
                        <span className="menu-text">{t('menu.file.svBridge')}</span>
                      </button>
                    </>
                  )}

                  {key === 'edit' && (
                    <>
                      <button
                        className="menu-item"
                        onClick={() => closeAnd(() => dispatch({ type: 'CLEAR_SELECTION' }))}
                      >
                        <span className="menu-check" />
                        <span className="menu-text">{t('menu.edit.clearSel')}</span>
                        <span className="menu-kbd">Esc</span>
                      </button>
                      <button
                        className="menu-item"
                        onClick={() => closeAnd(() => dispatch({ type: 'CLEAR_HIGHLIGHT' }))}
                      >
                        <span className="menu-check" />
                        <span className="menu-text">{t('menu.edit.clearHl')}</span>
                        <span className="menu-kbd">Esc</span>
                      </button>
                      <div className="menu-sep" />
                      <button
                        className="menu-item"
                        disabled={clkRstNetPaths.length === 0}
                        onClick={() =>
                          closeAnd(() =>
                            dispatch({
                              type: 'SET_TERMINAL_BULK',
                              netPaths: clkRstNetPaths,
                              enabled: true,
                              toastText: t('toast.terminalizedClk', { count: clkRstNetPaths.length }),
                            })
                          )
                        }
                      >
                        <span className="menu-check" />
                        <span className="menu-text">{t('menu.edit.termClk')}</span>
                      </button>
                      <button
                        className="menu-item"
                        disabled={clkRstNetPaths.length === 0}
                        onClick={() =>
                          closeAnd(() =>
                            dispatch({
                              type: 'SET_TERMINAL_BULK',
                              netPaths: clkRstNetPaths,
                              enabled: false,
                              toastText: t('toast.restoredClk', { count: clkRstNetPaths.length }),
                            })
                          )
                        }
                      >
                        <span className="menu-check" />
                        <span className="menu-text">{t('menu.edit.restoreClk')}</span>
                      </button>
                      <div className="menu-sep" />
                      <button
                        className="menu-item"
                        onClick={() =>
                          closeAnd(() =>
                            dispatch({ type: 'RESET_ALL_COLUMNS', toastText: t('toast.columnsReset') })
                          )
                        }
                      >
                        <span className="menu-check" />
                        <span className="menu-text">{t('menu.edit.resetCols')}</span>
                      </button>
                    </>
                  )}

                  {key === 'view' && (
                    <>
                      <button
                        className="menu-item"
                        onClick={() => closeAnd(() => dispatch({ type: 'REQUEST_FIT' }))}
                      >
                        <span className="menu-check" />
                        <span className="menu-text">{t('menu.view.fit')}</span>
                        <span className="menu-kbd">F</span>
                      </button>
                      <button
                        className="menu-item"
                        onClick={() => closeAnd(() => dispatch({ type: 'REQUEST_ZOOM', kind: 'in' }))}
                      >
                        <span className="menu-check" />
                        <span className="menu-text">{t('menu.view.zoomIn')}</span>
                        <span className="menu-kbd">+</span>
                      </button>
                      <button
                        className="menu-item"
                        onClick={() => closeAnd(() => dispatch({ type: 'REQUEST_ZOOM', kind: 'out' }))}
                      >
                        <span className="menu-check" />
                        <span className="menu-text">{t('menu.view.zoomOut')}</span>
                        <span className="menu-kbd">-</span>
                      </button>
                      <button
                        className="menu-item"
                        onClick={() => closeAnd(() => dispatch({ type: 'REQUEST_ZOOM', kind: 'reset' }))}
                      >
                        <span className="menu-check" />
                        <span className="menu-text">{t('menu.view.zoom100')}</span>
                        <span className="menu-kbd">0</span>
                      </button>
                      <div className="menu-sep" />
                      <button
                        className="menu-item"
                        onClick={() =>
                          closeAnd(() =>
                            dispatch({
                              type: 'SET_PANEL_LAYOUT',
                              patch: { leftOpen: !state.panels.leftOpen },
                            })
                          )
                        }
                      >
                        <span className="menu-check">{state.panels.leftOpen && <Check size={12} />}</span>
                        <span className="menu-text">{t('menu.view.leftPanel')}</span>
                        <span className="menu-kbd">Ctrl+B</span>
                      </button>
                      <button
                        className="menu-item"
                        onClick={() =>
                          closeAnd(() =>
                            dispatch({
                              type: 'SET_PANEL_LAYOUT',
                              patch: { rightOpen: !state.panels.rightOpen },
                            })
                          )
                        }
                      >
                        <span className="menu-check">{state.panels.rightOpen && <Check size={12} />}</span>
                        <span className="menu-text">{t('menu.view.rightPanel')}</span>
                        <span className="menu-kbd">Ctrl+I</span>
                      </button>
                      <button
                        className="menu-item"
                        onClick={() =>
                          closeAnd(() =>
                            dispatch({
                              type: 'SET_PANEL_LAYOUT',
                              patch: { bottomOpen: !state.panels.bottomOpen },
                            })
                          )
                        }
                      >
                        <span className="menu-check">{state.panels.bottomOpen && <Check size={12} />}</span>
                        <span className="menu-text">{t('menu.view.bottomPanel')}</span>
                        <span className="menu-kbd">Ctrl+J</span>
                      </button>
                      <button
                        className="menu-item"
                        onClick={() =>
                          closeAnd(() =>
                            dispatch({
                              type: 'SET_PANEL_LAYOUT',
                              patch: { toolbarOpen: !state.panels.toolbarOpen },
                            })
                          )
                        }
                      >
                        <span className="menu-check">{state.panels.toolbarOpen && <Check size={12} />}</span>
                        <span className="menu-text">{t('menu.view.quickStrip')}</span>
                      </button>
                      <button
                        className="menu-item"
                        onClick={() => closeAnd(() => dispatch({ type: 'TOGGLE_FOCUS_MODE' }))}
                      >
                        <span className="menu-check">{!anyPanelOpen && <Check size={12} />}</span>
                        <span className="menu-text">{t('menu.view.focusMode')}</span>
                        <span className="menu-kbd">Ctrl+\</span>
                      </button>
                      <div className="menu-sep" />
                      <button
                        className="menu-item"
                        onClick={() => closeAnd(() => dispatch({ type: 'TOGGLE_PARAM_WIRING' }))}
                      >
                        <span className="menu-check">{state.viewState.showParamWiring && <Check size={12} />}</span>
                        <span className="menu-text">{t('menu.view.paramWiring')}</span>
                      </button>
                      <button
                        className="menu-item"
                        onClick={() => closeAnd(() => dispatch({ type: 'SET_THEME', theme: 'dark' }))}
                      >
                        <span className="menu-check">{state.theme === 'dark' && <Check size={12} />}</span>
                        <span className="menu-text">{t('menu.view.themeDark')}</span>
                      </button>
                      <button
                        className="menu-item"
                        onClick={() => closeAnd(() => dispatch({ type: 'SET_THEME', theme: 'vscode' }))}
                      >
                        <span className="menu-check">{state.theme === 'vscode' && <Check size={12} />}</span>
                        <span className="menu-text">{t('menu.view.themeVscode')}</span>
                      </button>
                      <button
                        className="menu-item"
                        onClick={() => closeAnd(() => dispatch({ type: 'SET_THEME', theme: 'light' }))}
                      >
                        <span className="menu-check">{state.theme === 'light' && <Check size={12} />}</span>
                        <span className="menu-text">{t('menu.view.themeLight')}</span>
                      </button>
                      <div className="menu-sep" />
                      <div className="menu-section-label">
                        {t('menu.view.language')} <ChevronRight size={10} />
                      </div>
                      {locales.map((l) => (
                        <button
                          key={l.code}
                          className="menu-item"
                          onClick={() => closeAnd(() => setLocale(l.code))}
                        >
                          <span className="menu-check">{locale === l.code && <Check size={12} />}</span>
                          <span className="menu-text">{l.nativeName}</span>
                        </button>
                      ))}
                    </>
                  )}

                  {key === 'design' && (
                    <>
                      <button
                        className="menu-item"
                        onClick={() =>
                          closeAnd(() => {
                            dispatch({ type: 'SET_INSPECTOR_TAB', tab: 'abstractions' });
                            dispatch({ type: 'SET_PANEL_LAYOUT', patch: { rightOpen: true } });
                          })
                        }
                      >
                        <span className="menu-check" />
                        <span className="menu-text">{t('menu.design.abstractions')}</span>
                      </button>
                      <button
                        className="menu-item"
                        onClick={() => closeAnd(handleLoadExampleRules)}
                      >
                        <span className="menu-check" />
                        <span className="menu-text">{t('menu.design.loadRules')}</span>
                      </button>
                      <div className="menu-sep" />
                      <button
                        className="menu-item"
                        onClick={() => closeAnd(() => requestExpandAll(state.design.topPath))}
                      >
                        <span className="menu-check" />
                        <span className="menu-text">{t('menu.design.expandAll')}</span>
                      </button>
                      <button
                        className="menu-item"
                        onClick={() =>
                          closeAnd(() =>
                            dispatch({
                              type: 'COLLAPSE_ALL_DESCENDANTS',
                              rootPath: state.design.topPath,
                              index: designIndex,
                              toastText: t('toast.collapsedContainers', {
                                count: designIndex.descendantCountByPath.get(state.design.topPath) ?? 1,
                              }),
                            })
                          )
                        }
                      >
                        <span className="menu-check" />
                        <span className="menu-text">{t('menu.design.collapseAll')}</span>
                      </button>
                    </>
                  )}

                  {key === 'help' && (
                    <>
                      <button
                        className="menu-item"
                        onClick={() => closeAnd(() => dispatch({ type: 'SET_SHORTCUTS_MODAL', open: true }))}
                      >
                        <span className="menu-check" />
                        <span className="menu-text">{t('menu.help.shortcuts')}</span>
                      </button>
                      <button
                        className="menu-item"
                        onClick={() => closeAnd(() => dispatch({ type: 'SET_ABOUT_MODAL', open: true }))}
                      >
                        <span className="menu-check" />
                        <span className="menu-text">{t('menu.help.about')}</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="menubar-right">
        <span className="menubar-design-tag">{state.design.designName}</span>
      </div>

      <input ref={irFileRef} type="file" accept=".json" hidden onChange={handleImportIR} />
      <input ref={snapFileRef} type="file" accept=".json" hidden onChange={handleImportSnapshot} />
    </nav>
  );
}
