import { useRef } from 'react';
import {
  Camera,
  Cpu,
  Download,
  FileJson,
  GitBranch,
  Globe,
  Maximize2,
  Moon,
  Radio,
  Sun,
  Upload,
} from 'lucide-react';
import { DEMO_REGISTRY } from '../demos';
import { useI18n } from '../i18n';
import { exportIRJson, parseIRJsonText } from '../ir/bridgeClient';
import { exportSnapshot } from '../state/viewState';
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

export function Toolbar() {
  const { state, dispatch, importSnapshotObject } = useAppStore();
  const { locale, setLocale, locales, t } = useI18n();
  const irFileRef = useRef<HTMLInputElement>(null);
  const snapFileRef = useRef<HTMLInputElement>(null);

  const clkRstNetPaths = state.design.nets
    .filter((n) => n.isClockOrReset)
    .map((n) => n.path);
  const allClkTerminalized =
    clkRstNetPaths.length > 0 &&
    clkRstNetPaths.every((np) => Boolean(state.viewState.terminalizedNets[np]));

  const handleImportIR = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const res = parseIRJsonText(text);
    if (!res.ok) {
      dispatch({
        type: 'SHOW_TOAST',
        text: t('toast.invalidIr', { error: res.errors[0] }),
        tone: 'warn',
      });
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
      const parsed: unknown = JSON.parse(text);
      importSnapshotObject(parsed);
    } catch (err) {
      dispatch({
        type: 'SHOW_TOAST',
        text: t('toast.invalidSnap', { error: err instanceof Error ? err.message : String(err) }),
        tone: 'warn',
      });
    }
  };

  const handleExportSnapshot = () => {
    const snap = exportSnapshot(
      state.viewState,
      state.design.designName,
      state.design.topPath
    );
    const slug = state.design.topPath.replace(/[^a-zA-Z0-9_-]/g, '_');
    triggerJsonDownload(`${slug}.elabview-snapshot.json`, JSON.stringify(snap, null, 2));
    dispatch({ type: 'SHOW_TOAST', text: t('toast.snapExported'), tone: 'success' });
  };

  const handleExportIR = () => {
    const slug = state.design.topPath.replace(/[^a-zA-Z0-9_-]/g, '_');
    triggerJsonDownload(`${slug}.design-ir.json`, exportIRJson(state.design));
    dispatch({ type: 'SHOW_TOAST', text: t('toast.irExported'), tone: 'success' });
  };

  return (
    <header className="toolbar">
      <div className="toolbar-group">
        <div className="brand">
          <div className="brand-mark">EV</div>
          <span className="brand-name">ANF-ElabView</span>
          <span className="brand-tag">{t('app.brandTag')}</span>
        </div>

        <select
          className="toolbar-select"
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

        <div className="toolbar-divider" />

        <button className="toolbar-btn" onClick={() => irFileRef.current?.click()} title={t('toolbar.importIrTitle')}>
          <FileJson size={14} />
          {t('toolbar.importIr')}
        </button>
        <button className="toolbar-btn" onClick={handleExportIR} title={t('toolbar.exportIrTitle')}>
          <Download size={14} />
          {t('toolbar.exportIr')}
        </button>

        <div className="toolbar-divider" />

        <button className="toolbar-btn" onClick={() => snapFileRef.current?.click()} title={t('toolbar.importSnapTitle')}>
          <Upload size={14} />
          {t('toolbar.importSnap')}
        </button>
        <button className="toolbar-btn" onClick={handleExportSnapshot} title={t('toolbar.exportSnapTitle')}>
          <Camera size={14} />
          {t('toolbar.exportSnap')}
        </button>
      </div>

      <div className="toolbar-group">
        <button
          className="toolbar-btn"
          onClick={() => dispatch({ type: 'SET_BRIDGE_MODAL', open: true })}
          title={t('toolbar.svBridgeTitle')}
        >
          <Cpu size={14} />
          {t('toolbar.svBridge')}
        </button>

        <button
          className={`toolbar-btn ${state.viewState.showParamWiring ? 'active' : ''}`}
          onClick={() => dispatch({ type: 'TOGGLE_PARAM_WIRING' })}
          title={t('toolbar.paramWiringTitle')}
        >
          <GitBranch size={14} />
          {t('toolbar.paramWiring')}
        </button>

        {clkRstNetPaths.length > 0 && (
          <button
            className={`toolbar-btn ${allClkTerminalized ? 'active' : ''}`}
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
            <Radio size={14} />
            {allClkTerminalized ? t('toolbar.clkTermsActive') : t('toolbar.clkTermsAction')}
          </button>
        )}

        <button
          className="toolbar-btn"
          onClick={() => dispatch({ type: 'REQUEST_FIT' })}
          title={t('toolbar.fitTitle')}
        >
          <Maximize2 size={14} />
          {t('toolbar.fit')}
        </button>

        <div className="toolbar-lang-wrap" title={t('toolbar.languageTitle')}>
          <Globe size={13} style={{ color: 'var(--text-muted)' }} />
          <select
            className="toolbar-lang-select"
            value={locale}
            onChange={(e) => setLocale(e.target.value)}
            aria-label={t('toolbar.languageTitle')}
          >
            {locales.map((l) => (
              <option key={l.code} value={l.code}>
                {l.nativeName}
              </option>
            ))}
          </select>
        </div>

        <button
          className="toolbar-btn"
          onClick={() => dispatch({ type: 'TOGGLE_THEME' })}
          title={t('toolbar.themeTitle')}
          aria-label={t('toolbar.themeTitle')}
        >
          {state.theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
        </button>
      </div>

      <input ref={irFileRef} type="file" accept=".json" hidden onChange={handleImportIR} />
      <input ref={snapFileRef} type="file" accept=".json" hidden onChange={handleImportSnapshot} />
    </header>
  );
}
