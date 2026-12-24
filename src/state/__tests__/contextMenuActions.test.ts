import { describe, expect, it } from 'vitest';
import { elaborateSystolicArray } from '../../demos/systolicArrayDemo';
import { buildDesignIndex } from '../../ir/validate';
import { computeContextMenuActions } from '../contextMenuActions';
import { createInitialViewState } from '../viewState';

describe('Multi-select context menu intersection', () => {
  const design = elaborateSystolicArray({ ROWS: 2, COLS: 2 });
  const index = buildDesignIndex(design);
  const view = createInitialViewState(['top.clk']);

  it('shows collapse actions for a single container module', () => {
    const actions = computeContextMenuActions({ modules: ['top.u_array'], nets: [] }, index, view);
    const ids = actions.map((a) => a.id);
    expect(ids).toContain('collapse-node');
    expect(ids).toContain('expand-all');
    expect(ids).toContain('jump-source');
  });

  it('intersects container + leaf modules so container-only collapse actions disappear', () => {
    const actions = computeContextMenuActions(
      { modules: ['top.u_array', 'top.u_input_loader'], nets: [] },
      index,
      view
    );
    const ids = actions.map((a) => a.id);
    expect(ids).not.toContain('collapse-node');
    expect(ids).not.toContain('expand-all');
    expect(ids).toContain('hl-nets-all');
    expect(ids).toContain('set-alias');
  });

  it('intersects module + net selection to only shared metadata actions', () => {
    const actions = computeContextMenuActions(
      { modules: ['top.u_input_loader'], nets: ['top.act_stream'] },
      index,
      view
    );
    const ids = actions.map((a) => a.id);
    expect(ids).toEqual(['set-alias', 'set-color', 'clear-color']);
  });
});
