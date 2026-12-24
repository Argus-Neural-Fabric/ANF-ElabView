# ANF-ElabView

An interactive, elaboration-aware RTL visualization Web UI for SystemVerilog/Verilog — built for hierarchical architecture exploration, constrained column layout, and semantic signal abstraction.

Part of the **Argus Neural Fabric** ecosystem · Licensed under **Apache-2.0**.

## Key Capabilities (v0.1)

- **Elaborated Design IR v1.0**: Decoupled JSON contract separating RTL elaboration (Slang / `pyslang` Bridge or custom scripts) from the interactive Web UI.
- **Parameterized Live Demos**:
  - **8×8 Systolic Array** (`ROWS`, `COLS`, `DATA_W`, `ACC_W` live overrides with instant re-elaboration and path-anchored state preservation).
  - **SoC Subsystem** (3-level nested hierarchy with AXI-Lite interfaces, packed command descriptors, and FSM feedback loops).
- **Constrained Column Layout Engine**:
  - 2D regular-grid recognition renders an 8×8 systolic array as a crisp **8×8 matrix** (avoiding the classic 15-column DAG diamond).
  - Feedback-aware cycle-breaking DAG solver + barycenter crossing reduction for general RTL hierarchies.
  - Controlled single- and multi-selected (`Ctrl`-click) drag reordering inside and across columns with live drop guides.
- **Independent Collapse Memory**: Toggling a parent container never overwrites its children's collapse states. Expanding >40 descendants triggers a performance confirmation modal.
- **Semantic Visual De-noising**:
  - Four-side port mapping (`input` left, `output` right, compact `param` pill top with toggleable physical wiring, `inout` bottom), each independently switchable between **Show / Arrow / Hide**.
  - **Virtual Terminals** for high-fanout nets (`clk`, `rst_n`, etc.) with synchronized cross-highlighting on hover.
  - **Composite Bus Expansion** for `interface` / `modport` and nested `typedef struct packed` ports.
  - Strictly decoupled **Selection** vs **Highlight**, plus **strict intersection** multi-select right-click menus.
- **Path-Anchored Snapshots**: Export/import a single JSON snapshot keyed by stable RTL hierarchical paths (no brittle pixel coordinates).
- **Dual-Mode Jump to Source**: Built-in read-only SystemVerilog source drawer with line highlighting plus configurable `vscode://file/...` external IDE launcher.

## Quick Start

```bash
npm install
npm run dev
```

Available scripts:

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite development server (`http://localhost:5173`) |
| `npm run typecheck` | Run TypeScript strict type checking (`tsc --noEmit`) |
| `npm run test` | Run Vitest unit test suite |
| `npm run build` | Type-check and build production bundle into `dist/` |

## Architecture Overview

```text
src/
  ir/          Elaborated Design IR v1 schema, validator, index builder, bridge contract
  demos/       Parameterized 8x8 systolic array & SoC subsystem RTL demo generators
  layout/      Port/Bus expander, constrained column solver, orthogonal wire router
  state/       Path-anchored ViewState, snapshot import/export, menu intersection, store
  canvas/      HiDPI Canvas 2D renderer, camera math, spatial hit-tester, drag viewport
  components/  Toolbar, Hierarchy tree, Inspector, ContextMenu, SourceDrawer, Modals
docs/
  ir-schema.md Elaborated Design IR v1.0 & Slang Bridge API specification
```

## Roadmap (v0.2+)

- Live `pyslang` / Slang HTTP Bridge server for real SystemVerilog/Verilog projects
- Custom virtual hierarchies (multi-select module grouping & tinting) and user-defined nested Bus creation
- Declarative rule engine (`my_bus = ...`, `my_hier = ...`) & Signal Sets
- Optional flattened/dashed-box hierarchy visualization
