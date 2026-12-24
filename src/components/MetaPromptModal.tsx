import { useEffect, useState } from 'react';
import { Cable, Layers, Palette, Radio, Tag } from 'lucide-react';
import { useI18n } from '../i18n';
import { CUSTOM_COLOR_PALETTE } from '../state/viewState';
import { useAppStore } from '../state/store';

export function MetaPromptModal() {
  const { state, dispatch } = useAppStore();
  const { t } = useI18n();
  const [text, setText] = useState('');

  useEffect(() => {
    if (!state.metaPrompt) return;
    if (state.metaPrompt.kind === 'alias') {
      const first = state.metaPrompt.targets.modules[0] ?? state.metaPrompt.targets.nets[0];
      setText(first ? (state.viewState.aliases[first] ?? '') : '');
    } else if (state.metaPrompt.kind === 'rename-hier' && state.metaPrompt.targetId) {
      const vh = state.viewState.virtualHierarchies.find((x) => x.id === state.metaPrompt!.targetId);
      setText(vh?.name ?? '');
    } else {
      setText('');
    }
  }, [state.metaPrompt, state.viewState.aliases, state.viewState.virtualHierarchies]);

  if (!state.metaPrompt) return null;
  const { kind, targets, targetId } = state.metaPrompt;

  const title =
    kind === 'alias'
      ? t('modal.setAliasTitle')
      : kind === 'color'
      ? t('modal.setColorTitle')
      : kind === 'create-hier'
      ? t('modal.createHierTitle')
      : kind === 'rename-hier'
      ? t('modal.renameHierTitle')
      : kind === 'create-bus'
      ? t('modal.createBusTitle')
      : t('modal.addSignalSetTitle');

  const Icon =
    kind === 'alias'
      ? Tag
      : kind === 'color'
      ? Palette
      : kind === 'create-hier' || kind === 'rename-hier'
      ? Layers
      : kind === 'create-bus'
      ? Cable
      : Radio;

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = text.trim();
    if (kind === 'alias') {
      dispatch({ type: 'SET_ALIAS', modules: targets.modules, nets: targets.nets, alias: text });
    } else if (kind === 'create-hier' && val) {
      dispatch({
        type: 'CREATE_VIRTUAL_HIER',
        name: val,
        memberPaths: targets.modules,
        toastText: t('toast.groupCreated', { name: val }),
      });
    } else if (kind === 'rename-hier' && val && targetId) {
      dispatch({
        type: 'RENAME_VIRTUAL_HIER',
        id: targetId,
        name: val,
        toastText: t('toast.groupRenamed', { name: val }),
      });
    } else if (kind === 'create-bus' && val) {
      dispatch({
        type: 'CREATE_CUSTOM_BUS',
        name: val,
        memberIds: targets.nets,
        toastText: t('toast.busCreated', { name: val }),
      });
    } else if (kind === 'add-signal-set' && val) {
      dispatch({
        type: 'CREATE_OR_APPEND_SIGNAL_SET',
        name: val,
        netPaths: targets.nets,
        toastText: t('toast.signalSetUpdated', { name: val }),
      });
    }
    dispatch({ type: 'CLOSE_META_PROMPT' });
  };

  return (
    <div className="modal-backdrop" onClick={() => dispatch({ type: 'CLOSE_META_PROMPT' })}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">
          <Icon size={15} />
          <span>{title}</span>
        </div>

        {kind === 'color' ? (
          <>
            <div className="swatch-row" style={{ marginTop: 10 }}>
              {CUSTOM_COLOR_PALETTE.map((hex) => (
                <button
                  key={hex}
                  className="swatch-btn"
                  style={{ background: hex, width: 26, height: 26 }}
                  onClick={() => {
                    dispatch({
                      type: 'SET_COLOR',
                      modules: targets.modules,
                      nets: targets.nets,
                      color: hex,
                    });
                    dispatch({ type: 'CLOSE_META_PROMPT' });
                  }}
                />
              ))}
            </div>
            <div className="modal-actions">
              <button
                className="chip-btn"
                onClick={() => {
                  dispatch({
                    type: 'SET_COLOR',
                    modules: targets.modules,
                    nets: targets.nets,
                    color: null,
                  });
                  dispatch({ type: 'CLOSE_META_PROMPT' });
                }}
              >
                {t('modal.resetColor')}
              </button>
              <button className="chip-btn" onClick={() => dispatch({ type: 'CLOSE_META_PROMPT' })}>
                {t('modal.close')}
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={handleTextSubmit}>
            <input
              autoFocus
              className="text-input"
              placeholder={
                kind === 'alias'
                  ? t('modal.aliasPlaceholder')
                  : kind === 'create-hier' || kind === 'rename-hier'
                  ? t('modal.hierPlaceholder')
                  : kind === 'create-bus'
                  ? t('modal.busPlaceholder')
                  : t('modal.signalSetPlaceholder')
              }
              value={text}
              onChange={(e) => setText(e.target.value)}
            />

            {kind === 'add-signal-set' && state.viewState.signalSets.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <div className="insp-label" style={{ marginBottom: 6 }}>
                  {t('modal.existingSignalSet')}
                </div>
                {state.viewState.signalSets.map((ss) => (
                  <button
                    key={ss.id}
                    type="button"
                    className="list-item-btn"
                    onClick={() => {
                      dispatch({
                        type: 'CREATE_OR_APPEND_SIGNAL_SET',
                        name: ss.name,
                        netPaths: targets.nets,
                        existingId: ss.id,
                        toastText: t('toast.signalSetUpdated', { name: ss.name }),
                      });
                      dispatch({ type: 'CLOSE_META_PROMPT' });
                    }}
                  >
                    <span>{ss.name}</span>
                    <span style={{ color: 'var(--text-muted)' }}>
                      {t('abs.membersCount', { count: ss.netPaths.length })}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="chip-btn"
                onClick={() => dispatch({ type: 'CLOSE_META_PROMPT' })}
              >
                {t('modal.cancel')}
              </button>
              <button type="submit" className="chip-btn primary">
                {kind === 'alias' || kind === 'rename-hier' ? t('modal.apply') : t('modal.create')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
