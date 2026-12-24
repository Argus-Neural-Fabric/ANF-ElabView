# ANF-ElabView

An interactive, elaboration-aware RTL visualization Web UI for SystemVerilog/Verilog — built for hierarchical architecture exploration, constrained column layout, semantic signal abstraction, and community-extensible internationalization.

Part of the **Argus Neural Fabric** ecosystem · Licensed under **Apache-2.0**.

## Key Capabilities (v0.2)

- **Elaborated Design IR v1.0 + `pyslang` SV Bridge**:
  - Decoupled JSON contract separating RTL elaboration from interactive visualization.
  - Built-in optional Python FastAPI + `pyslang` Bridge (`bridge/`) supporting real SystemVerilog `generate`, `interface`/`modport`, `typedef struct packed`, parameter overrides, and CLI export.
- **Parameterized Live Demos**:
  - **8×8 Systolic Array** (`ROWS`, `COLS`, `DATA_W`, `ACC_W` live overrides with instant re-elaboration and path-anchored state preservation).
  - **SoC Subsystem** (3-level nested hierarchy with AXI-Lite interfaces, packed command descriptors, and FSM feedback loops).
- **Constrained Column Layout Engine**:
  - 2D regular-grid recognition renders an 8×8 systolic array as a crisp **8×8 matrix** (avoiding the classic 15-column DAG diamond).
  - Feedback-aware cycle-breaking DAG solver + barycenter crossing reduction for general RTL hierarchies.
  - Controlled single- and multi-selected (`Ctrl`-click) drag reordering inside and across columns with live drop guides.
- **Semantic Abstractions & Visual De-noising**:
  - Independent collapse memory + performance warning when expanding >40 descendants.
  - Four-side port mapping (`input` left, `output` right, compact `param` pill top with toggleable physical wiring, `inout` bottom), each switchable between **Show / Arrow / Hide**.
  - **Virtual Terminals** for high-fanout nets (`clk`, `rst_n`, etc.) with synchronized cross-highlighting on hover.
  - **Composite Bus Expansion** for `interface` / `modport` and nested `typedef struct packed` ports.
  - **Custom Virtual Hierarchies** (multi-select modules or rules) rendered as tinted dashed frames.
  - **Nested Custom Buses** (Bus-in-Bus bundling with cycle protection and expand/collapse toggle).
  - **Declarative Rule Engine** (`my_bus = pat1, pat2`, `hier:col0_pes = *gen_col[0]*`, glob `* ?`, and `/regex/`).
  - **Signal Sets** for global cross-hierarchy highlighting of both physical wires and virtual terminals.
- **Decoupled Community i18n Library (`src/i18n/`)**:
  - Zero-framework-dependency runtime registry with pure JSON packs (`en`, `zh-CN`), compile-time key checking, automatic English fallback, and contributor parity tests. See [docs/i18n.md](docs/i18n.md).
- **Path-Anchored Snapshots & Dual-Mode Jump to Source**:
  - Single JSON snapshot keyed strictly by RTL hierarchical paths (backward-compatible with v0.1 snapshots).
  - Built-in SystemVerilog source drawer with line highlighting plus configurable `vscode://file/...` external IDE launcher.

## Quick Start

### Frontend

```bash
npm install
npm run dev
```

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite development server (`http://localhost:5173`) |
| `npm run typecheck` | Run TypeScript strict type checking (`tsc --noEmit`) |
| `npm run test` | Run Vitest unit test suite |
| `npm run build` | Type-check and build production bundle into `dist/` |

### Optional `pyslang` SV Bridge

See [docs/bridge.md](docs/bridge.md) for setup, HTTP API, and CLI usage.

## Documentation

- [docs/ir-schema.md](docs/ir-schema.md) — Elaborated Design IR v1.0 & snapshot format
- [docs/i18n.md](docs/i18n.md) — Adding community language packs
- [docs/bridge.md](docs/bridge.md) — Real `pyslang` SystemVerilog Elaboration Bridge
- [docs/release.md](docs/release.md) — Portable executable & single-file offline HTML viewer builds
