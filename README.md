# ANF-ElabView

**English** · [简体中文](README.zh-CN.md)

An interactive, elaboration-aware RTL visualization workstation for **SystemVerilog / Verilog** — designed for architecture comprehension, code walkthroughs, and design reviews.

Part of the **Argus Neural Fabric** ecosystem · Licensed under **Apache-2.0**.

---

## Why ANF-ElabView?

| Pain Point in Existing Tools | ANF-ElabView Approach |
| --- | --- |
| Vivado Schematic / BD is heavy and layout drifts unpredictably | Fast **Canvas 2D** viewport with deterministic **constrained column layout** and **2D regular-grid recognition** (an 8×8 systolic array renders as an **8×8 matrix**, not a 15-column diamond) |
| Yosys / Netlistsvg focuses on gate-level netlists and loses RTL intent | **Elaboration-aware IR v1.0** backed by **Slang (`pyslang`)**: keeps parameterized `generate` hierarchy, `typedef struct packed`, `interface` / `modport`, and vendor blackbox primitives (`[PRIM]`) intact |
| High-fanout `clk` / `rst` nets drown out datapaths | **Virtual Terminals** with synchronized cross-highlighting, per-side **Show / Arrow / Hide** folding, **Custom Virtual Hierarchies**, **Nested Custom Buses**, **Declarative Rules**, and **Signal Sets** |
| View tweaks break when RTL changes | **Path-anchored Snapshots** (zero pixel coordinates) keyed strictly by RTL hierarchical paths |

> **Strict Read-Only Guarantee**: ANF-ElabView never modifies, creates, or leaves any files inside your RTL source directories.

---

## Key Features

- **Elaborated Design IR v1.0 & `pyslang` Bridge**
  - Decoupled JSON IR separating RTL elaboration from interactive visualization.
  - Built-in optional Python + `pyslang` backend supporting directories (auto `pkg/` → `if/` → RTL ordering), `.f` filelists (`+incdir+`, `+define+`, `-D`, `-f`), parameter overrides (`-P`), continuous `assign` penetration, `interface`/`modport` field directions, composite `busMembers` synthesis, parameter inheritance nets, and unresolved vendor primitives (`[PRIM]` blackboxes with zero Vivado/Unisim dependency).
- **Swiss-Grid / Modern EDA Workstation UI**
  - Flat, crisp 1px engineering drafting aesthetic with **three themes**: **Dark Drafting**, **VS Code Gray**, and **Light Paper**.
  - Classic top menu bar (`File | Edit | View | Design | Help`), toggleable compact quick strip, bottom 22px engineering status bar (pure, unobstructed canvas), and **independently collapsible & drag-resizable** Left (`Hierarchy`), Right (`Inspector`), and Bottom (`Source`) panels.
- **Constrained Layout & Interactions**
  - Independent collapse memory (collapsing a parent never overwrites child collapse states), plus performance warning when expanding >40 descendants.
  - Constrained single-node and **2D block-preserving multi-column drag** (`Ctrl+Click`), plus **marquee box-select** (`Shift+Drag` or Box tool).
  - Smart initial collapse for large real designs (>30 instances): expands top level, collapses `depth >= 1` subsystems, and auto-terminalizes `clk`/`rst`.
- **Semantic Abstractions & Visual De-Noising**
  - Four-side port mapping: `input` (left), `output` (right), compact `param` pill (top, with optional physical inheritance wiring), `inout` (bottom).
  - **Virtual Terminals** (hover any badge to cross-highlight all matching terminals).
  - **Composite Bus Expansion** for `interface` / `modport` and nested `typedef struct packed` ports.
  - **Custom Virtual Hierarchies** (rename, recolor, dashed frame), **Nested Custom Buses** (Bus-in-Bus with cycle protection; double-click canvas bus to expand/collapse), **Declarative Rule Engine**, and **Signal Sets**.
  - Strictly decoupled **Selection** vs **Highlight**, and **strict-intersection multi-select right-click menus**.
- **Community-Extensible i18n (`src/i18n/`)**
  - Framework-free JSON language registry shipping **English (`en`)** and **Simplified Chinese (`zh-CN`)** with automatic English fallback. See [docs/i18n.md](docs/i18n.md).
- **Dual-Mode Jump to Source**
  - Built-in SystemVerilog source drawer with line highlighting plus configurable `vscode://file/...` external IDE launcher.

---

## Getting Started

Choose the workflow that fits your setup:

### Option A — Portable Executable (Recommended, Zero Setup)

Download `anf-elabview-windows-x64.exe` (Windows) or `anf-elabview-linux-x64` (Linux) from Releases (or build it via [docs/release.md](docs/release.md)). Pre-built macOS binaries are not currently provided; macOS users can use Option B or Option C. It bundles the Web UI, FastAPI server, and native `pyslang` compiler in one executable — **no Node.js, Python, or Conda needed**.

```bash
# Open built-in demos in your browser
./anf-elabview

# Load a real SystemVerilog/Verilog directory directly (read-only)
./anf-elabview --top anf_npu_top path/to/rtl

# Pass a filelist, preprocessor macros (-D), include dirs (-I), and parameter overrides (-P)
./anf-elabview --top my_top design.f -D SYNTHESIS=1 -I path/to/inc -P ROWS=4 -P COLS=4

# Headless Linux EDA server mode (browse remotely via http://<server-ip>:8765)
./anf-elabview --no-browser --host 0.0.0.0 --port 8765 --top my_top path/to/rtl
```

### Option B — Single-File Offline HTML Viewer

Download `ANF-ElabView-Viewer.html` (or run `npm run build:singlefile`). Double-click to open in any modern browser — no server required. Perfect for sharing architecture reviews with teammates alongside exported `.design-ir.json` and `.elabview-snapshot.json` files.

### Option C — Run from Source (Development)

**Prerequisites**: Node.js 20+ (and optionally Python 3.11+ for the `pyslang` bridge).

```bash
# 1. Start the frontend dev server
npm install
npm run dev
# -> Open http://localhost:5173

# 2. (Optional) Start the pyslang SV elaboration bridge in a second terminal
pip install -r bridge/requirements.txt
uvicorn bridge.server:app --host 127.0.0.1 --port 8765
```

---

## Tutorial 1: Explore the Built-In Parameterized 8×8 Systolic Array

1. Launch ANF-ElabView — it opens directly onto the **8×8 Systolic Array** (`anf_systolic_top`).
   - Notice `top.u_array` renders as an exact **8 columns × 8 rows** matrix instead of a skewed DAG diamond.
   - `clk` and `rst_n` are pre-terminalized so the datapath stays readable.
2. **Test Dynamic Parameter Overrides**:
   - With nothing selected, look at the right **Inspector → Top Parameter Overrides**.
   - Change `ROWS` to `4` and `COLS` to `4`, then click **Apply & Re-Elaborate**.
   - Your view state (collapsed modules, aliases, virtual terminals, expanded buses) is preserved automatically.
3. **Expand Composite `struct` / `interface` Bus Ports**:
   - Click `u_input_loader` in the Hierarchy tree (or on canvas).
   - Click the `+` chevron next to `act_pkt_o` (`pe_act_pkt_t`) or `s_axis` (`axis_if.slave`) to split the Bus into sub-field pins and wires. Click `+` on `meta` to expand a **nested struct**.
4. **Use the Declarative Rule Engine**:
   - Switch the right Inspector tab to **Abstractions**.
   - Click **Load Example Rules**:
     - `col0_pes = *gen_col[0]*` draws a dashed **Virtual Hierarchy** frame around Column 0.
     - `row0_act_bus = top.u_array.act_r0_*` bundles Row 0 activation links into a colored **Custom Bus** (double-click any bundled Bus wire on canvas to toggle expand/collapse).
5. **Jump to Source**:
   - Select any module and click **Source** in the Inspector (or right-click → **Jump to Source**).
   - The bottom Source Drawer opens directly at the module's SystemVerilog declaration line. Set **Workspace Root** in Overview to enable one-click **Open in VS Code**.
6. **Save & Restore Your Review State**:
   - Open **File → Export Snapshot** to download a path-anchored `.elabview-snapshot.json`.
   - Even after changing parameters or editing RTL, **File → Import Snapshot** restores every matching alias, color, collapse state, rule, virtual group, custom bus, and signal set while safely skipping stale paths.

---

## Tutorial 2: Visualize Your Own SystemVerilog / Verilog Project

Your source directory is **strictly read-only** — ANF-ElabView never modifies or writes files into it.

### Method 1 — Direct CLI / Portable Executable

```bash
# Point directly at an RTL directory (auto-orders pkg/ and if/ before modules)
./anf-elabview --top my_top /path/to/rtl

# Or export an IR JSON for offline sharing in ANF-ElabView-Viewer.html
python -m bridge.elaborator /path/to/rtl --top my_top -o my_top.design-ir.json
```

### Method 2 — Standard `.f` Filelist

ANF-ElabView understands standard EDA filelists including `+incdir+`, `+define+`, `-D`, nested `-f`, and `//` or `#` comments:

```text
// design.f
+incdir+./include
+define+SYNTHESIS=1
./pkg/my_pkg.sv
./if/my_bus_if.sv
./rtl/my_sub.sv
./rtl/my_top.sv
```

```bash
./anf-elabview --top my_top design.f
```

### Method 3 — Live Inside the Web UI (`SV Bridge`)

1. Start the bridge (`uvicorn bridge.server:app --host 127.0.0.1 --port 8765`, or launch `anf-elabview`).
2. Click **SV Bridge** in the Quick Strip (or **File → SV Elaboration Bridge…**).
3. Click **Check** — confirm `Connected: pyslang <version>`.
4. Choose **Directory / Filelist / SV File** (or **Inline SV Code**), enter **Top Module Name**, optional **Defines (`-D`, JSON)** and **Parameter Overrides (JSON)**, then click **Elaborate via Slang**.

### How Vendor Primitives & Large Designs Are Handled

- Unresolved vendor primitives (e.g., `xpm_memory_sdpram`, `xpm_memory_tdpram`, `DSP48E2`, `URAM288`, `RAMB18E2`) are automatically rendered as **dashed amber blackbox leaf nodes** labeled `[PRIM] <module_name>` with their connected ports — **no Vivado or Unisim simulation library required**.
- Designs with **>30 instances** automatically open with only the top level expanded (`depth >= 1` collapsed) and `clk`/`rst` nets converted to virtual terminals so complex SoCs and NPUs remain legible on first load.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `F` | Fit entire design to viewport |
| `+` / `-` / `0` | Zoom in / Zoom out / Reset 100% |
| `Space + Drag` | Temporarily pan canvas |
| `Shift + Drag` | Marquee box-select modules or wires |
| `Ctrl + Click` | Additive multi-select (modules / wires / terminals) |
| `Ctrl + Drag` | Constrained drag (preserves 2D relative offsets across columns) |
| `Double-Click` | Toggle collapse on container module or bundled Custom Bus wire |
| `Ctrl + B` | Toggle left **Hierarchy** sidebar |
| `Ctrl + I` | Toggle right **Inspector** sidebar |
| `Ctrl + J` | Toggle bottom **Source** drawer |
| `Ctrl + \` | Toggle Focus Mode (canvas only) |
| `Esc` | Close menu/modal, or clear highlight → clear selection |

---

## Development Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite development server (`http://localhost:5173`) |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm run test` | Run Vitest unit test suite |
| `npm run build` | Type-check and build production bundle into `dist/` |
| `npm run build:singlefile` | Build self-contained offline viewer into `dist-singlefile/index.html` |
| `pytest bridge/test_elaborator.py -v` | Run `pyslang` bridge unit & read-only invariant tests |
| `python release/build_portable.py` | Build portable executable + offline HTML viewer into `release-dist/` |

---

## Architecture

```text
src/
  ir/          Elaborated Design IR v1.0 schema, validator, index builder, bridge client
  demos/       Parameterized 8x8 systolic array & SoC subsystem RTL demos
  layout/      Port/Bus expander, constrained column solver, orthogonal wire router
  state/       Path-anchored ViewState, rule engine, menu intersection, store
  canvas/      HiDPI Canvas 2D renderer, camera math, hit-tester, marquee/block drag
  components/  MenuBar, QuickStrip, StatusBar, Hierarchy, Inspector, SourceDrawer, Modals
  i18n/        Decoupled runtime locale registry + pure JSON packs (en, zh-CN)
bridge/
  elaborator.py  Read-only pyslang elaborator (dirs/.f/-D/blackboxes/modports/assign/params)
  server.py      FastAPI bridge server + embedded frontend static host
  launcher.py    Portable CLI entry point (`anf-elabview`)
release/
  build_portable.py  Cross-platform PyInstaller + single-file HTML builder
docs/
  ir-schema.md   Elaborated Design IR v1.0 & snapshot schema
  bridge.md      pyslang bridge setup, flags, and API reference
  i18n.md        Community translation contributor guide
  release.md     Packaging & GitHub Actions release pipeline
```

## Documentation

- [docs/ir-schema.md](docs/ir-schema.md) — Elaborated Design IR v1.0 & snapshot format
- [docs/bridge.md](docs/bridge.md) — `pyslang` SystemVerilog elaboration bridge
- [docs/i18n.md](docs/i18n.md) — Adding community language packs
- [docs/release.md](docs/release.md) — Portable executable & single-file HTML viewer builds

## License

Apache License 2.0 — see [LICENSE](LICENSE).
