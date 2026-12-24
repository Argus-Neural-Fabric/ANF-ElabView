import { AlertTriangle } from 'lucide-react';
import { useI18n } from '../i18n';
import { useAppStore } from '../state/store';

export function PerfWarningModal() {
  const { state, designIndex, dispatch } = useAppStore();
  const { t } = useI18n();
  if (!state.perfWarning.open) return null;

  return (
    <div className="modal-backdrop">
      <div className="modal-card">
        <div className="modal-title">
          <AlertTriangle size={18} style={{ color: 'var(--warn)' }} />
          <span>{t('perf.title')}</span>
        </div>
        <div className="modal-desc">
          {t('perf.descPrefix')}
          <code>{state.perfWarning.targetPath}</code>
          {t('perf.descMid')}
          <strong>{state.perfWarning.descendantCount}</strong>
          {t('perf.descSuffix')}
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
            {t('perf.cancel')}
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
            {t('perf.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}
