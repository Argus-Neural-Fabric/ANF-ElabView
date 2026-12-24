import type { DesignIR } from '../ir/types';
import { elaborateSystolicArray } from './systolicArrayDemo';
import { elaborateSocSubsystem } from './socSubsystemDemo';

export interface DemoSpec {
  id: string;
  label: string;
  description: string;
  elaborate: (overrides?: Record<string, number | string>) => DesignIR;
  defaultTerminalizedNets: string[];
  defaultCollapsedPaths: string[];
}

export const DEMO_REGISTRY: DemoSpec[] = [
  {
    id: 'systolic-8x8',
    label: '8×8 Systolic Array',
    description: 'Parameterized 2D MAC array with AXIS interfaces, packed structs, and clk/rst fanout',
    elaborate: elaborateSystolicArray,
    defaultTerminalizedNets: ['top.clk', 'top.rst_n', 'top.u_array.clk', 'top.u_array.rst_n'],
    defaultCollapsedPaths: [],
  },
  {
    id: 'soc-subsystem',
    label: 'SoC Subsystem',
    description: '3-level nested hierarchy with AXI-Lite, packed command descriptors, and feedback loops',
    elaborate: elaborateSocSubsystem,
    defaultTerminalizedNets: ['soc_top.clk', 'soc_top.rst_n'],
    defaultCollapsedPaths: [],
  },
];

export function getDemoById(demoId: string): DemoSpec | undefined {
  return DEMO_REGISTRY.find((d) => d.id === demoId);
}

export function reElaborateDemo(
  demoId: string,
  overrides: Record<string, number | string>
): DesignIR | null {
  const spec = getDemoById(demoId);
  if (!spec) return null;
  return spec.elaborate(overrides);
}
