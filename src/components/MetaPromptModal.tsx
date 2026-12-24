import { useEffect, useState } from 'react';
import { Palette, Tag } from 'lucide-react';
import { CUSTOM_COLOR_PALETTE } from '../state/viewState';
import { useAppStore } from '../state/store';

export function MetaPromptModal() {
  const { state, dispatch } = useAppStore();
  const [alias, setAlias] = useState('');

  useEffect(() => {
    if (!state.metaPrompt) return;
    const first = state.metaPrompt.targets.modules[0] ?? state.metaPrompt.targets.nets[0];
    setAlias(first ? (state.viewState.aliases[first] ?? '') : '');
  }, [state.metaPrompt, state.viewState.aliases]);

  if (!state.metaPrompt) return null;
  const { kind, targets } = state.metaPrompt;

  return (
    <div
      className="modal-backdrop"
      onClick={() => dispatch({ type: 'CLOSE_META_PROMPT' })}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">
          {kind === 'alias' ? <Tag size={16} /> : <Palette size={16} />}
          <span>{kind === 'alias' ? 'Set Display Alias' : 'Choose Custom Color'}</span>
        </div>

        {kind === 'alias' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              dispatch({ type: 'SET_ALIAS', modules: targets.modules, nets: targets.nets, alias });
              dispatch({ type: 'CLOSE_META_PROMPT' });
            }}
          >
            <input
              autoFocus
              className="text-input"
              placeholder="Leave empty to reset original name"
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
            />
            <div className="modal-actions">
              <button
                type="button"
                className="chip-btn"
                onClick={() => dispatch({ type: 'CLOSE_META_PROMPT' })}
              >
                Cancel
              </button>
              <button type="submit" className="chip-btn primary">
                Apply Alias
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="swatch-row" style={{ marginTop: 10 }}>
              {CUSTOM_COLOR_PALETTE.map((hex) => (
                <button
                  key={hex}
                  className="swatch-btn"
                  style={{ background: hex, width: 32, height: 32 }}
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
                Reset Color
              </button>
              <button className="chip-btn" onClick={() => dispatch({ type: 'CLOSE_META_PROMPT' })}>
                Close
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
