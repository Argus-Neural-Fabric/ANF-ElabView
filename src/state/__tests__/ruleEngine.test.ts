import { describe, expect, it } from 'vitest';
import { elaborateSystolicArray } from '../../demos/systolicArrayDemo';
import { buildDesignIndex } from '../../ir/validate';
import { evaluateRules, mergeEffectiveAbstractions, parseRuleLine } from '../ruleEngine';
import {
  createInitialViewState,
  exportSnapshot,
  importSnapshot,
  makeBusRef,
  resolveCustomBusLeafNets,
  wouldCreateBusCycle,
  type CustomBusDef,
} from '../viewState';

describe('Declarative rule engine & v0.2 abstractions', () => {
  const design = elaborateSystolicArray({ ROWS: 4, COLS: 4 });
  const index = buildDesignIndex(design);

  it('parses bus and hierarchy rule syntax cleanly', () => {
    expect(parseRuleLine('row0_act_bus = top.u_array.act_r0_*')).toEqual({
      kind: 'bus',
      targetName: 'row0_act_bus',
      expression: 'top.u_array.act_r0_*',
    });
    expect(parseRuleLine('hier:col0_pes = *gen_col[0]*')).toEqual({
      kind: 'hierarchy',
      targetName: 'col0_pes',
      expression: '*gen_col[0]*',
    });
    expect(parseRuleLine('bus:ctrl_sigs = /valid|ready/')).toEqual({
      kind: 'bus',
      targetName: 'ctrl_sigs',
      expression: '/valid|ready/',
    });
    expect(parseRuleLine('missing equals')).toBeNull();
  });

  it('evaluates glob, regex, and comma-separated rules accurately', () => {
    const res = evaluateRules(
      [
        {
          id: 'r1',
          kind: 'hierarchy',
          targetName: 'col0_pes',
          expression: '*gen_col[0]*',
          enabled: true,
        },
        {
          id: 'r2',
          kind: 'bus',
          targetName: 'row0_act_bus',
          expression: 'top.u_array.act_r0_c0, top.u_array.act_r0_c1',
          enabled: true,
        },
        {
          id: 'r3',
          kind: 'bus',
          targetName: 'disabled_bus',
          expression: '/clk/',
          enabled: false,
        },
      ],
      index
    );

    expect(res.matchCountByRuleId.r1).toBe(4);
    expect(res.ruleVirtualHierarchies[0].memberPaths.length).toBe(4);
    expect(res.matchCountByRuleId.r2).toBeGreaterThanOrEqual(2);
    expect(res.ruleCustomBuses.length).toBe(1); // r3 disabled
  });

  it('flattens nested Bus-in-Bus safely and detects reference cycles', () => {
    const buses: CustomBusDef[] = [
      { id: 'b_leaf', name: 'leaf', memberIds: ['top.array_en', 'top.bp_stall'], collapsed: true },
      { id: 'b_outer', name: 'outer', memberIds: [makeBusRef('b_leaf'), 'top.w_col_bus'], collapsed: true },
    ];
    expect(resolveCustomBusLeafNets('b_outer', buses)).toEqual([
      'top.array_en',
      'top.bp_stall',
      'top.w_col_bus',
    ]);
    expect(wouldCreateBusCycle('b_leaf', 'b_outer', buses)).toBe(true);
    expect(wouldCreateBusCycle('b_outer', 'b_leaf', buses)).toBe(false);
  });

  it('persists v0.2 abstractions in snapshots and remains backward-compatible with v0.1', () => {
    const state = createInitialViewState(['top.clk']);
    state.virtualHierarchies.push({
      id: 'vh1',
      name: 'Loaders',
      memberPaths: ['top.u_input_loader', 'top.u_weight_ctrl'],
    });
    state.customBuses.push({
      id: 'cb1',
      name: 'CtrlBus',
      memberIds: ['top.array_en', 'top.bp_stall'],
      collapsed: true,
    });
    state.rules.push({
      id: 'rr1',
      kind: 'hierarchy',
      targetName: 'col0',
      expression: '*gen_col[0]*',
      enabled: true,
    });
    state.signalSets.push({
      id: 'ss1',
      name: 'Handshake',
      netPaths: ['top.array_en', 'top.bp_stall'],
    });

    const snap = exportSnapshot(state, design.designName, design.topPath);
    const restored = importSnapshot(snap, index, createInitialViewState());
    expect(restored.ok).toBe(true);
    if (restored.ok) {
      expect(restored.result.nextState.virtualHierarchies.length).toBe(1);
      expect(restored.result.nextState.customBuses.length).toBe(1);
      expect(restored.result.nextState.rules.length).toBe(1);
      expect(restored.result.nextState.signalSets.length).toBe(1);
      const eff = mergeEffectiveAbstractions(restored.result.nextState, index);
      expect(eff.virtualHierarchies.length).toBe(2); // manual + rule
    }

    // Legacy v0.1 snapshot lacking v0.2 fields
    const legacySnap = {
      schemaVersion: '1.0',
      kind: 'anf-elabview-snapshot',
      designName: design.designName,
      topPath: design.topPath,
      exportedAt: new Date().toISOString(),
      state: { collapsedByPath: { 'top.u_array': true }, aliases: { 'top.u_input_loader': 'In' } },
    };
    const legacyRes = importSnapshot(legacySnap, index, createInitialViewState());
    expect(legacyRes.ok).toBe(true);
    if (legacyRes.ok) {
      expect(legacyRes.result.nextState.virtualHierarchies).toEqual([]);
      expect(legacyRes.result.nextState.customBuses).toEqual([]);
      expect(legacyRes.result.nextState.rules).toEqual([]);
      expect(legacyRes.result.nextState.signalSets).toEqual([]);
    }
  });
});
