import { useRef } from 'react';
import {
  Camera,
  Download,
  FileJson,
  GitBranch,
  Maximize2,
  Moon,
  Radio,
  Sun,
  Upload,
} from 'lucide-react';
import { DEMO_REGISTRY } from '../demos';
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
        text: `Invalid IR JSON: ${res.errors[0]}`,
        tone: 'warn',
      });
      return;
    }
    dispatch({ type: 'LOAD_DESIGN', design: res.design, demoId: null });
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
        text: `Invalid snapshot JSON: ${err instanceof Error ? err.message : String(err)}`,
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
    dispatch({ type: 'SHOW_TOAST', text: 'Snapshot exported (path-anchored)', tone: 'success' });
  };

  const handleExportIR = () => {
    const slug = state.design.topPath.replace(/[^a-zA-Z0-9_-]/g, '_');
    triggerJsonDownload(`${slug}.design-ir.json`, exportIRJson(state.design));
    dispatch({ type: 'SHOW_TOAST', text: 'Elaborated Design IR v1 exported', tone: 'success' });
  };

  return (
    <header className="toolbar">
      <div className="toolbar-group">
        <div className="brand">
          <div className="brand-mark">EV</div>
          <span className="brand-name">ANF-ElabView</span>
          <span className="brand-tag">IR v1.0</span>
        </div>

        <select
          className="toolbar-select"
          value={state.activeDemoId ?? '__custom__'}
          onChange={(e) => {
            if (e.target.value !== '__custom__') {
              dispatch({ type: 'LOAD_DEMO', demoId: e.target.value });
            }
          }}
          aria-label="Select RTL design demo"
        >
          {DEMO_REGISTRY.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
          {!state.activeDemoId && <option value="__custom__">{state.design.designName}</option>}
        </select>

        <div className="toolbar-divider" />

        <button className="toolbar-btn" onClick={() => irFileRef.current?.click()} title="Import Elaborated Design IR JSON">
          <FileJson size={14} />
          Import IR
        </button>
        <button className="toolbar-btn" onClick={handleExportIR} title="Export current Design IR JSON">
          <Download size={14} />
          Export IR
        </button>

        <div className="toolbar-divider" />

        <button className="toolbar-btn" onClick={() => snapFileRef.current?.click()} title="Import path-anchored view snapshot">
          <Upload size={14} />
          Import Snap
        </button>
        <button className="toolbar-btn" onClick={handleExportSnapshot} title="Export single-file view snapshot">
          <Camera size={14} />
          Export Snap
        </button>
      </div>

      <div className="toolbar-group">
        <button
          className={`toolbar-btn ${state.viewState.showParamWiring ? 'active' : ''}`}
          onClick={() => dispatch({ type: 'TOGGLE_PARAM_WIRING' })}
          title="Toggle physical top-edge parameter pins and inheritance wires"
        >
          <GitBranch size={14} />
          Param Wiring
        </button>

        {clkRstNetPaths.length > 0 && (
          <button
            className={`toolbar-btn ${allClkTerminalized ? 'active' : ''}`}
            onClick={() =>
              dispatch({
                type: 'SET_TERMINAL_BULK',
                netPaths: clkRstNetPaths,
                enabled: !allClkTerminalized,
              })
            }
            title="Convert all clock/reset nets to virtual terminals (or restore wires)"
          >
            <Radio size={14} />
            {allClkTerminalized ? 'clk/rst Terminals' : 'Terminalize clk/rst'}
          </button>
        )}

        <button
          className="toolbar-btn"
          onClick={() => dispatch({ type: 'REQUEST_FIT' })}
          title="Fit entire design to viewport (F)"
        >
          <Maximize2 size={14} />
          Fit
        </button>

        <button
          className="toolbar-btn"
          onClick={() => dispatch({ type: 'TOGGLE_THEME' })}
          title="Switch Dark / Light theme"
          aria-label="Toggle theme"
        >
          {state.theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
        </button>
      </div>

      <input ref={irFileRef} type="file" accept=".json" hidden onChange={handleImportIR} />
      <input ref={snapFileRef} type="file" accept=".json" hidden onChange={handleImportSnapshot} />
    </header>
  );
}
