import { describe, expect, it } from 'vitest';
import { elaborateSystolicArray } from '../../demos/systolicArrayDemo';
import { elaborateSocSubsystem } from '../../demos/socSubsystemDemo';
import { buildDesignIndex, validateDesignIR } from '../validate';

describe('Elaborated Design IR v1 validation', () => {
  it('validates the default 8x8 systolic array demo IR cleanly', () => {
    const design = elaborateSystolicArray();
    const res = validateDesignIR(design);
    expect(res.ok).toBe(true);
    const index = buildDesignIndex(design);
    expect(index.allModulePaths.length).toBe(1 + 4 + 64); // top + 4 sub + 64 PEs
    expect(index.descendantCountByPath.get('top.u_array')).toBe(64);
  });

  it('validates the 3-level SoC subsystem demo IR cleanly', () => {
    const design = elaborateSocSubsystem({ ADDR_W: 48, DATA_W: 128 });
    const res = validateDesignIR(design);
    expect(res.ok).toBe(true);
    expect(design.parameterOverrides.ADDR_W).toBe(48);
  });

  it('rejects malformed IR documents with clear errors', () => {
    const bad = {
      schemaVersion: '2.0',
      designName: '',
      topPath: 'missing_top',
      parameterOverrides: {},
      sources: {},
      root: {
        path: 'top',
        name: 'top',
        moduleName: 'top',
        params: [],
        ports: [{ name: 'bad', direction: 'sideways', type: { kind: 'scalar', width: 2 } }],
        children: [],
      },
      nets: [
        {
          path: 'top.ghost',
          name: 'ghost',
          kind: 'signal',
          bitWidth: 1,
          endpoints: [{ modulePath: 'top.nonexistent', portName: 'x' }],
        },
      ],
    };

    const res = validateDesignIR(bad);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.some((e) => e.includes('schemaVersion'))).toBe(true);
      expect(res.errors.some((e) => e.includes('invalid direction'))).toBe(true);
      expect(res.errors.some((e) => e.includes('scalar width'))).toBe(true);
      expect(res.errors.some((e) => e.includes('unknown modulePath'))).toBe(true);
    }
  });
});
