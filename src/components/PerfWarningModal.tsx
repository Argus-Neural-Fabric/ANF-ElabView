import { AlertTriangle } from 'lucide-react';
import { useAppStore } from '../state/store';

export function PerfWarningModal() {
  const { state, designIndex, dispatch } = useAppStore();
  if (!state.perfWarning.open) return null;

  return (
    <div className="modal-backdrop">
      <div className="modal-card">
        <div className="modal-title">
          <AlertTriangle size={18} style={{ color: 'var(--warn)' }} />
          <span>Large Hierarchy Expansion</span>
        </div>
        <div className="modal-desc">
          Expanding <code>{state.perfWarning.targetPath}</code> and all descendants will render{' '}
          <strong>{state.perfWarning.descendantCount}</strong> submodules simultaneously. Proceed?
        </div>
        <div className="modal-actions">
          <button
            className="chip-btn"
            onClick={() =>
              dispatch({
                type: 'SET_PERF_WARNING',
                state: { open: false, targetPath: '', descendantCount: 0 },
              })
            }
          >
            Cancel
          </button>
          <button
            className="chip-btn primary"
            onClick={() =>
              dispatch({
                type: 'EXPAND_ALL_CONFIRMED',
                rootPath: state.perfWarning.targetPath,
                index: designIndex,
              })
            }
          >
            Expand All
          </button>
        </div>
      </div>
    </div>
  );
}
