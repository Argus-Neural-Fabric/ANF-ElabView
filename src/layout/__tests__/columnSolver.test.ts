import { describe, expect, it } from 'vitest';
import { elaborateSystolicArray } from '../../demos/systolicArrayDemo';
import { elaborateSocSubsystem } from '../../demos/socSubsystemDemo';
import { computeLayout, type LayoutViewInput } from '../columnSolver';
import { makeBusKey } from '../../ir/types';
import { applyConstrainedMove } from '../../state/viewState';

const baseView = (overrides: Partial<LayoutViewInput> = {}): LayoutViewInput => ({
  collapsedByPath: {},
  columnOverrides: {},
  sideModes: {},
  expandedBusPaths: {},
  terminalizedNets: {},
  aliases: {},
  showParamWiring: false,
  ...overrides,
});

describe('Constrained column layout & wire router', () => {
  it('renders an 8x8 systolic array as exactly 8 columns x 8 rows (not a 15-col diamond)', () => {
    const design = elaborateSystolicArray({ ROWS: 8, COLS: 8 });
    const layout = computeLayout(design, baseView());
    const arrayNode = layout.nodeByPath.get('top.u_array');
    expect(arrayNode).toBeDefined();
    expect(arrayNode?.childColumnCount).toBe(8);

    const guides = layout.columnGuides.filter((g) => g.containerPath === 'top.u_array');
    expect(guides.length).toBe(8);
    for (const g of guides) {
      const moduleSlots = g.slots.filter((s) => s.modulePath !== undefined);
      expect(moduleSlots.length).toBe(8);
    }
  });

  it('keeps feedback loops without infinite recursion and routes feedback wires cleanly', () => {
    const design = elaborateSocSubsystem();
    const layout = computeLayout(design, baseView());
    expect(layout.nodes.length).toBeGreaterThan(5);
    const fbWire = layout.wires.find((w) => w.netPath === 'soc_top.cmd_ack');
    expect(fbWire).toBeDefined();
    expect(fbWire?.isFeedback).toBe(true);
  });

  it('preserves child collapse state independently when collapsing and re-expanding parent', () => {
    const design = elaborateSocSubsystem();
    const collapsedBefore = {
      'soc_top.u_ctrl_cluster': true,
      'soc_top.u_compute_tile': true,
    };
    const l1 = computeLayout(design, baseView({ collapsedByPath: { ...collapsedBefore, soc_top: true } }));
    expect(l1.nodeByPath.has('soc_top.u_ctrl_cluster')).toBe(false);

    // Re-expand parent without modifying child keys
    const l2 = computeLayout(design, baseView({ collapsedByPath: { ...collapsedBefore, soc_top: false } }));
    expect(l2.nodeByPath.get('soc_top.u_ctrl_cluster')?.isCollapsed).toBe(true);
    expect(l2.nodeByPath.get('soc_top.u_compute_tile')?.isCollapsed).toBe(true);
    expect(l2.nodeByPath.get('soc_top.u_mem_subsys')?.isCollapsed).toBe(false);
  });

  it('expands composite interface and nested struct Bus ports into sub-pins and member wires', () => {
    const design = elaborateSystolicArray({ ROWS: 2, COLS: 2 });
    const busKey = makeBusKey('top.u_input_loader', 'act_pkt_o');
    const nestedKey = makeBusKey('top.u_input_loader', 'act_pkt_o', 'meta');

    const collapsed = computeLayout(design, baseView());
    const loaderCollapsed = collapsed.nodeByPath.get('top.u_input_loader')!;
    expect(loaderCollapsed.pinMap.has('act_pkt_o::data')).toBe(false);

    const expanded = computeLayout(
      design,
      baseView({ expandedBusPaths: { [busKey]: true, [nestedKey]: true } })
    );
    const loaderExpanded = expanded.nodeByPath.get('top.u_input_loader')!;
    expect(loaderExpanded.pinMap.has('act_pkt_o::data')).toBe(true);
    expect(loaderExpanded.pinMap.has('act_pkt_o::meta')).toBe(true);
    expect(loaderExpanded.pinMap.has('act_pkt_o::meta.tag')).toBe(true);

    // Member wires replace parent bus wire
    const dataWire = expanded.wires.find((w) => w.netPath === 'top.act_stream.data');
    expect(dataWire).toBeDefined();
  });

  it('supports constrained column reorder and cross-column moves deterministically', () => {
    const design = elaborateSocSubsystem();
    const initial = computeLayout(design, baseView());
    const guides = initial.columnGuides.filter((g) => g.containerPath === 'soc_top');
    const currentCols = guides.map((g) => ({
      colIndex: g.colIndex,
      orderedModulePaths: g.slots.filter((s) => s.modulePath).map((s) => s.modulePath!),
    }));

    const nextOverrides = applyConstrainedMove(
      {},
      'soc_top',
      ['soc_top.u_mem_subsys'],
      0,
      -0.5,
      currentCols
    );

    const moved = computeLayout(design, baseView({ columnOverrides: nextOverrides }));
    const col0 = moved.columnGuides
      .filter((g) => g.containerPath === 'soc_top' && g.colIndex === 0)[0]
      .slots.filter((s) => s.modulePath)
      .map((s) => s.modulePath);
    expect(col0[0]).toBe('soc_top.u_mem_subsys');
  });

  it('preserves relative 2x2 block offsets when multi-dragging across columns', () => {
    const design = elaborateSystolicArray({ ROWS: 4, COLS: 4 });
    const initial = computeLayout(design, baseView());
    const guides = initial.columnGuides.filter((g) => g.containerPath === 'top.u_array');
    const currentCols = guides.map((g) => ({
      colIndex: g.colIndex,
      orderedModulePaths: g.slots.filter((s) => s.modulePath).map((s) => s.modulePath!),
    }));

    // Select a 2x2 block: (row 0..1, col 0..1)
    const p00 = 'top.u_array.gen_row[0].gen_col[0].u_pe';
    const p01 = 'top.u_array.gen_row[0].gen_col[1].u_pe';
    const p10 = 'top.u_array.gen_row[1].gen_col[0].u_pe';
    const p11 = 'top.u_array.gen_row[1].gen_col[1].u_pe';

    // Shift anchor p00 right by 1 column (col 0 -> col 1)
    const nextOverrides = applyConstrainedMove(
      {},
      'top.u_array',
      [p00, p01, p10, p11],
      1,
      0,
      currentCols,
      p00
    );

    // Relative column delta (+1) kept: p00/p10 moved to col 1, p01/p11 moved to col 2!
    expect(nextOverrides['top.u_array'][p00].col).toBe(1);
    expect(nextOverrides['top.u_array'][p10].col).toBe(1);
    expect(nextOverrides['top.u_array'][p01].col).toBe(2);
    expect(nextOverrides['top.u_array'][p11].col).toBe(2);
  });

  it('replaces terminalized nets with virtual terminal badges and zero physical wires', () => {
    const design = elaborateSystolicArray({ ROWS: 2, COLS: 2 });
    const layout = computeLayout(design, baseView({ terminalizedNets: { 'top.clk': true } }));
    expect(layout.wires.some((w) => w.netPath === 'top.clk')).toBe(false);
    const clkTerms = layout.terminals.filter((t) => t.netPath === 'top.clk');
    expect(clkTerms.length).toBeGreaterThanOrEqual(4);
  });

  it('computes Virtual Hierarchy bounding boxes around visible member nodes', () => {
    const design = elaborateSystolicArray({ ROWS: 2, COLS: 2 });
    const layout = computeLayout(
      design,
      baseView({
        virtualHierarchies: [
          {
            id: 'vh_loaders',
            name: 'Loaders',
            memberPaths: ['top.u_input_loader', 'top.u_weight_ctrl'],
            color: '#a78bfa',
          },
        ],
      })
    );
    expect(layout.virtualGroups.length).toBe(1);
    const vg = layout.virtualGroups[0];
    expect(vg.name).toBe('Loaders');
    const loader = layout.nodeByPath.get('top.u_input_loader')!;
    expect(vg.rect.x).toBeLessThan(loader.rect.x);
    expect(vg.rect.y).toBeLessThan(loader.rect.y);
  });

  it('bundles member wires when a Custom Bus is collapsed and expands them when opened', () => {
    const design = elaborateSystolicArray({ ROWS: 2, COLS: 2 });
    const buses = [
      {
        id: 'bus_ctrl',
        name: 'ctrl_bundle',
        memberIds: ['top.w_col_bus', 'top.array_en'],
        collapsed: true,
        color: '#22d3ee',
      },
    ];
    const collapsedLayout = computeLayout(design, baseView({ customBuses: buses }));
    const bundled = collapsedLayout.wires.filter((w) => w.customBusId === 'bus_ctrl');
    expect(bundled.length).toBe(1);
    expect(bundled[0].customBusMemberCount).toBe(2);

    const expandedLayout = computeLayout(
      design,
      baseView({ customBuses: [{ ...buses[0], collapsed: false }] })
    );
    const expandedWires = expandedLayout.wires.filter((w) => w.customBusId === 'bus_ctrl');
    expect(expandedWires.length).toBe(2);
  });
});
