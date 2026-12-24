import { describe, expect, it } from 'vitest';
import { elaborateSystolicArray } from '../../demos/systolicArrayDemo';
import { buildDesignIndex } from '../../ir/validate';
import { createInitialViewState, exportSnapshot, importSnapshot } from '../viewState';

describe('Path-anchored ViewState snapshots', () => {
  it('round-trips snapshot without storing pixel coordinates', () => {
    const design8 = elaborateSystolicArray({ ROWS: 8, COLS: 8 });
    const idx8 = buildDesignIndex(design8);
    const state = createInitialViewState(['top.clk', 'top.rst_n']);
    state.collapsedByPath['top.u_array'] = true;
    state.aliases['top.u_input_loader'] = 'AXIS Feeder';
    state.customColors['top.u_weight_ctrl'] = '#34d399';
    state.expandedBusPaths['top.u_input_loader::s_axis'] = true;

    const snap = exportSnapshot(state, design8.designName, design8.topPath);
    const json = JSON.stringify(snap);
    expect(json).not.toContain('"panX"');
    expect(json).not.toContain('"panY"');
    expect(json).not.toContain('"pixel"');

    const res = importSnapshot(JSON.parse(json), idx8, createInitialViewState());
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.result.skippedPaths).toHaveLength(0);
      expect(res.result.nextState.aliases['top.u_input_loader']).toBe('AXIS Feeder');
      expect(res.result.nextState.collapsedByPath['top.u_array']).toBe(true);
      expect(res.result.nextState.terminalizedNets['top.clk']).toBe(true);
    }
  });

  it('gracefully skips stale PE paths when restoring an 8x8 snapshot onto a 4x4 re-elaborated design', () => {
    const design8 = elaborateSystolicArray({ ROWS: 8, COLS: 8 });
    const design4 = elaborateSystolicArray({ ROWS: 4, COLS: 4 });
    const idx4 = buildDesignIndex(design4);

    const state = createInitialViewState(['top.clk']);
    state.aliases['top.u_array.gen_row[7].gen_col[7].u_pe'] = 'Corner PE';
    state.aliases['top.u_array.gen_row[1].gen_col[1].u_pe'] = 'Inner PE';

    const snap = exportSnapshot(state, design8.designName, design8.topPath);
    const res = importSnapshot(snap, idx4, createInitialViewState());
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.result.nextState.aliases['top.u_array.gen_row[1].gen_col[1].u_pe']).toBe('Inner PE');
      expect(res.result.nextState.aliases['top.u_array.gen_row[7].gen_col[7].u_pe']).toBeUndefined();
      expect(res.result.skippedPaths.some((p) => p.includes('gen_row[7].gen_col[7]'))).toBe(true);
    }
  });
});
