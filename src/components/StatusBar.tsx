import { Contrast, Globe, Moon, Sun } from 'lucide-react';
import { useI18n } from '../i18n';
import type { LayoutResult } from '../layout/types';
import { useAppStore } from '../state/store';

interface StatusBarProps {
  layout: LayoutResult;
  zoom: number;
}

export function StatusBar({ layout, zoom }: StatusBarProps) {
  const { state, dispatch } = useAppStore();
  const { locale, setLocale, locales, t } = useI18n();

  return (
    <footer className="statusbar">
      <div className="statusbar-group">
        <button
          className={`sb-toggle ${state.panels.leftOpen ? 'active' : ''}`}
          onClick={() => dispatch({ type: 'SET_PANEL_LAYOUT', patch: { leftOpen: !state.panels.leftOpen } })}
          title={t('quick.toggleLeft')}
        >
          {t('status.left')}
        </button>
        <button
          className={`sb-toggle ${state.panels.bottomOpen ? 'active' : ''}`}
          onClick={() => dispatch({ type: 'SET_PANEL_LAYOUT', patch: { bottomOpen: !state.panels.bottomOpen } })}
          title={t('quick.toggleBottom')}
        >
          {t('status.bottom')}
        </button>
        <button
          className={`sb-toggle ${state.panels.rightOpen ? 'active' : ''}`}
          onClick={() => dispatch({ type: 'SET_PANEL_LAYOUT', patch: { rightOpen: !state.panels.rightOpen } })}
          title={t('quick.toggleRight')}
        >
          {t('status.right')}
        </button>

        <span className="sb-sep" />
        <span className="sb-hint">{t('status.boxHint')}</span>

        {state.highlight.label && (
          <button
            className="sb-highlight-pill"
            onClick={() => dispatch({ type: 'CLEAR_HIGHLIGHT' })}
            title={t('hud.highlightClearTitle')}
          >
            {t('hud.highlightPrefix', { label: state.highlight.label })}
          </button>
        )}
      </div>

      <div className="statusbar-group sb-mono">
        <span>{Math.round(zoom * 100)}%</span>
        <span className="sb-sep" />
        <span>
          {layout.nodes.length} {t('hud.nodes')}
        </span>
        <span className="sb-sep" />
        <span>
          {layout.wires.length} {t('hud.wires')}
        </span>
        <span className="sb-sep" />
        <span>
          {layout.terminals.length} {t('hud.terms')}
        </span>
        {layout.virtualGroups.length > 0 && (
          <>
            <span className="sb-sep" />
            <span>
              {layout.virtualGroups.length} {t('hud.groups')}
            </span>
          </>
        )}
        <span className="sb-sep" />
        <label className="sb-lang" title={t('toolbar.languageTitle')}>
          <Globe size={11} />
          <select
            className="sb-lang-select"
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
        </label>
        <button
          className="sb-icon-btn"
          onClick={() => dispatch({ type: 'TOGGLE_THEME' })}
          title={t('toolbar.themeTitle')}
          aria-label={t('toolbar.themeTitle')}
        >
          {state.theme === 'dark' ? (
            <Moon size={11} />
          ) : state.theme === 'vscode' ? (
            <Contrast size={11} />
          ) : (
            <Sun size={11} />
          )}
        </button>
      </div>
    </footer>
  );
}
