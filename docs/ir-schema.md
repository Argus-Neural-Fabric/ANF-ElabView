# Elaborated Design IR v1.0 & Slang Bridge Contract

`ANF-ElabView` decouples SystemVerilog/Verilog elaboration from interactive visualization through a stable, self-contained JSON contract (`schemaVersion: "1.0"`).

## Top-Level Structure

```ts
interface DesignIR {
  schemaVersion: '1.0';
  designName: string;
  topPath: string;
  parameterOverrides: Record<string, number | string>;
  root: ModuleInstance;
  nets: NetDecl[];
  sources: Record<string, SourceFile>;
}
```

### Module Hierarchy & 2D Array Metadata

Each `ModuleInstance` carries a unique dot-separated hierarchical `path`, `params`, `ports`, `children`, and optional `sourceLoc`.

For `generate` 2D arrays (such as systolic arrays), emitting `arrayCoords` allows the layout engine to render a clean orthogonal grid instead of a DAG diamond:

```json
{
  "arrayCoords": { "group": "pe_grid", "row": 3, "col": 5 }
}
```

### Composite Bus Types (`interface` / `modport` / `struct packed`)

Ports use a recursive `PortTypeRef` union supporting `scalar`, `vector`, `struct`, and `interface`. Nested structs expand/collapse independently inside the UI.

### Nets & Bus Members

Each `NetDecl` specifies:
- `kind`: `"signal"` or `"param"`
- `endpoints`: `{ modulePath, portName, fieldPath?, direction? }[]`
- `isClockOrReset`: enables one-click virtual terminalization
- `isFeedbackHint`: helps break cyclic dependencies during column assignment and routes wires via upper/lower feedback channels
- `busMembers`: optional child nets rendered when either connected Bus port is expanded

## Path-Anchored Snapshot Format (`anf-elabview-snapshot` v1.0)

Snapshots serialize user state strictly by hierarchical paths (zero pixel coordinates):
- `collapsedByPath`
- `columnOverrides` (`containerPath -> childPath -> { col, order }`)
- `sideModes` (`input` / `output` / `param` / `inout` → `expanded` / `compressed` / `hidden`)
- `expandedBusPaths`
- `terminalizedNets`
- `aliases` & `customColors`
- `showParamWiring`, `ideUriTemplate`, `workspaceRootPath`

When importing onto a modified or re-elaborated design (e.g. `8×8` → `4×4`), missing paths are safely skipped and reported.

## Planned Slang / `pyslang` Bridge HTTP API

The frontend client in `src/ir/bridgeClient.ts` targets two JSON endpoints:

1. `GET /api/v1/health` → `{ ok: true, backend: "pyslang", slangVersion: "..." }`
2. `POST /api/v1/elaborate`
   - Request: `{ topModule, filelistPath?, defines?, parameterOverrides }`
   - Response: Valid `DesignIR` v1.0 JSON payload
