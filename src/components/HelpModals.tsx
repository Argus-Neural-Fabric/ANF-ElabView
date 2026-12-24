import { useI18n } from '../i18n';
import { useAppStore } from '../state/store';

export function HelpModals() {
  const { state, dispatch } = useAppStore();
  const { t } = useI18n();

  if (state.shortcutsModalOpen) {
    const rows: Array<[string, string]> = [
      ['F', t('help.sc.fit')],
      ['+ / - / 0', t('help.sc.zoom')],
      ['Ctrl + B', t('help.sc.left')],
      ['Ctrl + I', t('help.sc.right')],
      ['Ctrl + J', t('help.sc.bottom')],
      ['Ctrl + \\', t('help.sc.focus')],
      ['Shift + Drag', t('help.sc.box')],
      ['Ctrl + Click / Drag', t('help.sc.multi')],
      ['Space + Drag', t('help.sc.space')],
      ['Esc', t('help.sc.esc')],
    ];
    return (
      <div className="modal-backdrop" onClick={() => dispatch({ type: 'SET_SHORTCUTS_MODAL', open: false })}>
        <div className="modal-card" onClick={(e) => e.stopPropagation()}>
          <div className="modal-title">{t('help.shortcutsTitle')}</div>
          <div className="shortcut-table">
            {rows.map(([k, desc]) => (
              <div key={k} className="shortcut-row">
                <kbd className="kbd-chip">{k}</kbd>
                <span>{desc}</span>
              </div>
            ))}
          </div>
          <div className="modal-actions">
            <button
              className="chip-btn primary"
              onClick={() => dispatch({ type: 'SET_SHORTCUTS_MODAL', open: false })}
            >
              {t('modal.close')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (state.aboutModalOpen) {
    return (
      <div className="modal-backdrop" onClick={() => dispatch({ type: 'SET_ABOUT_MODAL', open: false })}>
        <div className="modal-card" onClick={(e) => e.stopPropagation()}>
          <div className="modal-title">{t('help.aboutTitle')}</div>
          <div className="modal-desc">{t('help.aboutBody')}</div>
          <div className="insp-path">ANF-ElabView v0.4.0-rc.1 · Design IR v1.0 · Apache-2.0</div>
          <div className="modal-actions">
            <button
              className="chip-btn primary"
              onClick={() => dispatch({ type: 'SET_ABOUT_MODAL', open: false })}
            >
              {t('modal.close')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
