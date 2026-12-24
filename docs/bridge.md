# `pyslang` SystemVerilog Elaboration Bridge

`bridge/` provides an optional Python backend powered by **Slang** (`pyslang`) that elaborates real SystemVerilog/Verilog RTL into ANF-ElabView's **Elaborated Design IR v1.0** JSON format.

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
- `POST /api/v1/elaborate` — accepts `{ topModule, filelistPath?, files?, svCode?, defines?, parameterOverrides }` and returns a valid `DesignIR` v1.0 JSON object.

## Run as a CLI Tool

```bash
python -m bridge.elaborator bridge/examples/tiny_systolic.sv \
  --top tiny_systolic_top \
  -P ROWS=4 -P COLS=4 -P DATA_W=16 \
  -o tiny_systolic.design-ir.json
```

The generated JSON can be imported directly via **Import IR** in the Web UI.

## What Is Extracted

- Parameterized `generate` hierarchy (automatically emits `arrayCoords` for nested 2D `gen_row[r].gen_col[c]` arrays)
- `typedef struct packed` and `interface` / `modport` composite Bus ports
- Inter-instance connectivity nets with heuristic `isClockOrReset` and `isFeedbackHint` annotations
- Embedded source files & declaration line numbers for Jump-to-Source
