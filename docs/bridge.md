# `pyslang` SystemVerilog Elaboration Bridge

`bridge/` provides an optional Python backend powered by **Slang** (`pyslang`) that elaborates real SystemVerilog/Verilog RTL into ANF-ElabView's **Elaborated Design IR v1.0** JSON format.

> **Strict Read-Only Guarantee**: The elaborator, HTTP bridge, and CLI launcher only ever read source files — they never modify, create, or leave files inside user RTL directories.

## Setup

```bash
pip install -r bridge/requirements.txt
```

## Run the HTTP Bridge Server

```bash
uvicorn bridge.server:app --host 127.0.0.1 --port 8765
```

Endpoints:
- `GET /api/v1/health` — returns `{ ok: true, backend: "pyslang", slangVersion: "..." }`
- `GET /api/v1/initial` — returns `{ hasInitial: boolean, design?: DesignIR }` when launched with CLI source arguments via `bridge/launcher.py`
- `POST /api/v1/elaborate` — accepts `{ topModule, filelistPath?, files?, includeDirs?, svCode?, defines?, parameterOverrides }` and returns a valid `DesignIR` v1.0 JSON object.

## Run as a CLI Tool

`collect_sources()` accepts any mix of **directories**, **`.f` filelists**, and **`.sv` / `.v` files**:

- **Directory**: scanned recursively and automatically ordered `pkg/` → `if/` → remaining RTL, adding source subdirectories as include paths.
- **`.f` / `.vc` filelist**: supports `+incdir+<dir>`, `+define+K[=V]`, `-D K[=V]`, nested `-f <file.f>`, and `//` or `#` comments.

```bash
# Export Design IR JSON from an RTL directory
python -m bridge.elaborator /path/to/rtl \
  --top my_top \
  -D SYNTHESIS=1 \
  -I /path/to/extra_inc \
  -P ROWS=4 -P COLS=4 \
  -o my_top.design-ir.json

# Or launch the integrated portable Web UI + bridge directly
python -m bridge.launcher --top my_top /path/to/rtl -D SYNTHESIS=1
```

## What Is Extracted

- Parameterized `generate` hierarchy (automatically emits `arrayCoords` for nested 2D `gen_row[r].gen_col[c]` arrays)
- `typedef struct packed` and `interface` / `modport` composite Bus ports with per-field directions (`master` → right/output, `slave` → left/input)
- Interface instance connectivity (`ArbitrarySymbol` resolution) and continuous `assign` alias penetration
- Synthesized `busMembers` on struct/interface nets for inline expansion in the Web UI
- Parameter inheritance nets (`kind: "param"`) connecting parent and child shared parameters
- Unresolved vendor primitives (`UninstantiatedDefSymbol`, e.g., `xpm_memory_sdpram`, `DSP48E2`, `URAM288`) emitted as blackbox leaf nodes (`isBlackbox: true`) with connected ports preserved
- Diagnostic summary (`errorCount`, `warningCount`, `blackboxCount`, `blackboxes`) in `metadata.diagnostics`
- Embedded source files & declaration line numbers for Jump-to-Source
