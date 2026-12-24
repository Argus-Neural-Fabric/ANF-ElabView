import { useState } from 'react';
import { CheckCircle2, Cpu, Play, X, XCircle } from 'lucide-react';
import { useI18n } from '../i18n';
import { checkBridgeHealth, elaborateViaBridge } from '../ir/bridgeClient';
import { useAppStore } from '../state/store';

const SAMPLE_SV = `typedef struct packed {
  logic [15:0] data;
  logic        valid;
} act_pkt_t;

interface axis_lite_if #(parameter int DATA_W = 16) (input logic clk);
  logic [DATA_W-1:0] tdata;
  logic              tvalid;
  logic              tready;
  modport master (output tdata, tvalid, input tready);
  modport slave  (input  tdata, tvalid, output tready);
endinterface

module tiny_pe #(parameter int DATA_W = 16) (
  input  logic     clk,
  input  logic     rst_n,
  input  act_pkt_t act_in,
  output act_pkt_t act_out
);
  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) act_out <= '0;
    else        act_out <= act_in;
  end
endmodule

module tiny_systolic_top #(
  parameter int ROWS = 2,
  parameter int COLS = 3,
  parameter int DATA_W = 16
) (
  input  logic     clk,
  input  logic     rst_n,
  axis_lite_if.slave s_axis,
  output act_pkt_t out_pkt
);
  act_pkt_t grid [ROWS][COLS+1];

  genvar r, c;
  generate
    for (r = 0; r < ROWS; r++) begin : gen_row
      for (c = 0; c < COLS; c++) begin : gen_col
        tiny_pe #(.DATA_W(DATA_W)) u_pe (
          .clk    (clk),
          .rst_n  (rst_n),
          .act_in (grid[r][c]),
          .act_out(grid[r][c+1])
        );
      end
    end
  endgenerate
  assign out_pkt = grid[0][COLS];
endmodule
`;

export function BridgeModal() {
  const { state, dispatch } = useAppStore();
  const { t } = useI18n();

  const [baseUrl, setBaseUrl] = useState('http://127.0.0.1:8765');
  const [topModule, setTopModule] = useState('tiny_systolic_top');
  const [mode, setMode] = useState<'file' | 'inline'>('inline');
  const [filelistPath, setFilelistPath] = useState('bridge/examples/tiny_systolic.sv');
  const [svCode, setSvCode] = useState(SAMPLE_SV);
  const [definesText, setDefinesText] = useState('{}');
  const [paramText, setParamText] = useState('{"ROWS": 2, "COLS": 3, "DATA_W": 16}');

  const [checking, setChecking] = useState(false);
  const [healthMsg, setHealthMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [elaborating, setElaborating] = useState(false);
  const [elabError, setElabError] = useState<string | null>(null);

  if (!state.bridgeModalOpen) return null;

  const handleCheck = async () => {
    setChecking(true);
    setHealthMsg(null);
    const res = await checkBridgeHealth({ baseUrl });
    setChecking(false);
    if (res.ok) {
      setHealthMsg({
        ok: true,
        text: t('bridge.statusOk', {
          backend: res.backend ?? 'pyslang',
          version: res.slangVersion ?? '',
        }),
      });
    } else {
      setHealthMsg({
        ok: false,
        text: t('bridge.statusErr', { error: res.error ?? 'unreachable' }),
      });
    }
  };

  const handleElaborate = async () => {
    setElabError(null);
    let overrides: Record<string, number | string> = {};
    let defines: Record<string, string> = {};
    try {
      const parsed: unknown = paramText.trim() ? JSON.parse(paramText) : {};
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        overrides = parsed as Record<string, number | string>;
      }
      const parsedDef: unknown = definesText.trim() ? JSON.parse(definesText) : {};
      if (typeof parsedDef === 'object' && parsedDef !== null && !Array.isArray(parsedDef)) {
        defines = parsedDef as Record<string, string>;
      }
    } catch (err) {
      setElabError(err instanceof Error ? err.message : String(err));
      return;
    }

    setElaborating(true);
    const res = await elaborateViaBridge(
      { baseUrl },
      {
        topModule: topModule.trim(),
        filelistPath: mode === 'file' ? filelistPath.trim() : undefined,
        svCode: mode === 'inline' ? svCode : undefined,
        defines,
        parameterOverrides: overrides,
      }
    );
    setElaborating(false);

    if (!res.ok) {
      setElabError(res.errors.join('\n'));
      return;
    }
    dispatch({
      type: 'LOAD_DESIGN',
      design: res.design,
      demoId: null,
      toastText: t('toast.loadedIr', { name: res.design.designName }),
    });
    dispatch({ type: 'SET_BRIDGE_MODAL', open: false });
  };

  return (
    <div className="modal-backdrop" onClick={() => dispatch({ type: 'SET_BRIDGE_MODAL', open: false })}>
      <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title" style={{ justifyContent: 'space-between' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <Cpu size={16} style={{ color: 'var(--accent)' }} />
            {t('bridge.title')}
          </span>
          <button
            className="chip-btn"
            style={{ height: 24, padding: '0 6px' }}
            onClick={() => dispatch({ type: 'SET_BRIDGE_MODAL', open: false })}
          >
            <X size={13} />
          </button>
        </div>

        <div className="insp-kv">
          <span className="insp-label">{t('bridge.urlLabel')}</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              className="text-input"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
            />
            <button className="chip-btn" onClick={handleCheck} disabled={checking}>
              {checking ? t('bridge.checking') : t('bridge.checkBtn')}
            </button>
          </div>
          {healthMsg && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                fontSize: 11.5,
                color: healthMsg.ok ? 'var(--success)' : 'var(--danger)',
                marginTop: 4,
              }}
            >
              {healthMsg.ok ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
              <span>{healthMsg.text}</span>
            </div>
          )}
        </div>

        <div className="insp-kv">
          <span className="insp-label">{t('bridge.topModuleLabel')}</span>
          <input
            className="text-input"
            value={topModule}
            onChange={(e) => setTopModule(e.target.value)}
          />
        </div>

        <div className="seg-group" style={{ gridTemplateColumns: '1fr 1fr', marginBottom: 10 }}>
          <button
            className={`seg-btn ${mode === 'inline' ? 'active' : ''}`}
            onClick={() => setMode('inline')}
          >
            {t('bridge.modeInline')}
          </button>
          <button
            className={`seg-btn ${mode === 'file' ? 'active' : ''}`}
            onClick={() => setMode('file')}
          >
            {t('bridge.modePath')}
          </button>
        </div>

        {mode === 'file' ? (
          <div className="insp-kv">
            <span className="insp-label">{t('bridge.modePath')}</span>
            <input
              className="text-input"
              placeholder={t('bridge.pathPlaceholder')}
              value={filelistPath}
              onChange={(e) => setFilelistPath(e.target.value)}
            />
          </div>
        ) : (
          <div className="insp-kv">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="insp-label">{t('bridge.svCodeLabel')}</span>
              <button
                className="chip-btn"
                style={{ height: 22, fontSize: 10.5 }}
                onClick={() => {
                  setTopModule('tiny_systolic_top');
                  setSvCode(SAMPLE_SV);
                  setParamText('{"ROWS": 2, "COLS": 3, "DATA_W": 16}');
                }}
              >
                {t('bridge.loadSampleBtn')}
              </button>
            </div>
            <textarea
              className="bridge-textarea"
              value={svCode}
              onChange={(e) => setSvCode(e.target.value)}
              spellCheck={false}
            />
          </div>
        )}

        <div className="insp-kv">
          <span className="insp-label">{t('bridge.definesLabel')}</span>
          <input
            className="text-input"
            style={{ fontFamily: 'var(--font-mono)' }}
            placeholder='{"SYNTHESIS": "1"}'
            value={definesText}
            onChange={(e) => setDefinesText(e.target.value)}
          />
        </div>

        <div className="insp-kv">
          <span className="insp-label">{t('bridge.paramOverridesLabel')}</span>
          <input
            className="text-input"
            style={{ fontFamily: 'var(--font-mono)' }}
            value={paramText}
            onChange={(e) => setParamText(e.target.value)}
          />
        </div>

        {elabError && (
          <div className="bridge-error">{elabError}</div>
        )}

        <div className="modal-actions">
          <button
            className="chip-btn"
            onClick={() => dispatch({ type: 'SET_BRIDGE_MODAL', open: false })}
          >
            {t('modal.cancel')}
          </button>
          <button className="chip-btn primary" onClick={handleElaborate} disabled={elaborating}>
            <Play size={12} />
            {elaborating ? t('bridge.elaborating') : t('bridge.elaborateBtn')}
          </button>
        </div>
      </div>
    </div>
  );
}
