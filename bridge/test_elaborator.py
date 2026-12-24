"""Unit tests for the pyslang SystemVerilog elaboration bridge."""

from pathlib import Path

from bridge.elaborator import elaborate_to_ir

EXAMPLE_SV = Path(__file__).parent / "examples" / "tiny_systolic.sv"


def test_elaborates_tiny_systolic_default():
    ir = elaborate_to_ir(top_module="tiny_systolic_top", files=[str(EXAMPLE_SV)])
    assert ir["schemaVersion"] == "1.0"
    assert ir["topPath"] == "tiny_systolic_top"
    root = ir["root"]
    # 2 x 3 = 6 generated PE instances
    assert len(root["children"]) == 6
    assert any(c.get("arrayCoords") is not None for c in root["children"])

    # Interface port & packed struct port extracted
    port_names = {p["name"] for p in root["ports"]}
    assert "s_axis" in port_names
    assert "out_pkt" in port_names
    out_pkt = next(p for p in root["ports"] if p["name"] == "out_pkt")
    assert out_pkt["type"]["kind"] == "struct"
    assert len(out_pkt["type"]["fields"]) == 2

    # Inter-PE nets resolved with generate-loop indices
    net_names = {n["name"] for n in ir["nets"]}
    assert "clk" in net_names
    assert "rst_n" in net_names
    assert "grid[0][1]" in net_names
    assert "grid[0][2]" in net_names

    # Continuous assign links PE[0][COLS-1].act_out -> top.out_pkt via grid[0][3]
    out_link = next(n for n in ir["nets"] if n["name"] == "grid[0][3]")
    assert any(
        ep["modulePath"] == "tiny_systolic_top" and ep["portName"] == "out_pkt"
        for ep in out_link["endpoints"]
    )

    # Composite struct net synthesizes busMembers (data, valid)
    g01 = next(n for n in ir["nets"] if n["name"] == "grid[0][1]")
    assert len(g01.get("busMembers", [])) == 2
    assert {m["name"] for m in g01["busMembers"]} == {"grid[0][1].data", "grid[0][1].valid"}

    # Interface modport directions extracted for top-level s_axis (slave)
    s_axis = next(p for p in root["ports"] if p["name"] == "s_axis")
    assert s_axis["type"]["kind"] == "interface"
    s_fields = {f["name"]: f.get("direction") for f in s_axis["type"]["fields"]}
    assert s_fields.get("tdata") == "input"
    assert s_fields.get("tvalid") == "input"
    assert s_fields.get("tready") == "output"

    # Parameter inheritance net emitted for DATA_W
    param_nets = [n for n in ir["nets"] if n["kind"] == "param" and n["name"] == "DATA_W"]
    assert len(param_nets) == 1
    assert len(param_nets[0]["endpoints"]) == 7  # top + 6 PEs


def test_blackbox_primitives_interface_nets_and_readonly(tmp_path: Path):
    pkg_dir = tmp_path / "pkg"
    if_dir = tmp_path / "if"
    rtl_dir = tmp_path / "rtl"
    pkg_dir.mkdir()
    if_dir.mkdir()
    rtl_dir.mkdir()

    (pkg_dir / "demo_pkg.sv").write_text(
        "package demo_pkg; typedef struct packed { logic [7:0] d; logic v; } pkt_t; endpackage\n",
        encoding="utf-8",
    )
    (if_dir / "demo_if.sv").write_text(
        "interface demo_bus_if;\n  logic [7:0] data;\n  logic valid;\n"
        "  modport master (output data, valid);\n"
        "  modport slave  (input  data, valid);\nendinterface\n",
        encoding="utf-8",
    )
    (rtl_dir / "top_mod.sv").write_text(
        "module prod(input logic clk, demo_bus_if.master bus_o); endmodule\n"
        "module cons(input logic clk, demo_bus_if.slave  bus_i); endmodule\n"
        "module top_mod(input logic clk, input logic rst_n, output logic dout);\n"
        "  demo_bus_if u_bus();\n"
        "  prod u_p(.clk(clk), .bus_o(u_bus));\n"
        "  cons u_c(.clk(clk), .bus_i(u_bus));\n"
        "  vendor_sram_prim u_ram(.clka(clk), .rstb(rst_n), .doutb(dout));\n"
        "endmodule\n",
        encoding="utf-8",
    )

    before_snapshot = {
        str(p.relative_to(tmp_path)): p.stat().st_mtime_ns
        for p in sorted(tmp_path.rglob("*"))
        if p.is_file()
    }

    ir = elaborate_to_ir(top_module="top_mod", files=[str(tmp_path)])
    root = ir["root"]
    children = {c["name"]: c for c in root["children"]}

    # Unresolved vendor primitive emitted as blackbox
    assert "u_ram" in children
    assert children["u_ram"].get("isBlackbox") is True
    assert children["u_ram"]["moduleName"] == "vendor_sram_prim"
    assert ir["metadata"]["diagnostics"]["blackboxCount"] == 1
    assert "vendor_sram_prim" in ir["metadata"]["diagnostics"]["blackboxes"]

    # Interface ArbitrarySymbol net connects prod -> cons cleanly with master/slave directions
    u_bus_nets = [n for n in ir["nets"] if n["name"] == "u_bus"]
    assert len(u_bus_nets) == 1
    ep_dirs = {ep["modulePath"]: ep["direction"] for ep in u_bus_nets[0]["endpoints"]}
    assert ep_dirs["top_mod.u_p"] == "output"
    assert ep_dirs["top_mod.u_c"] == "input"

    # Strict read-only guarantee: source directory is completely untouched
    after_snapshot = {
        str(p.relative_to(tmp_path)): p.stat().st_mtime_ns
        for p in sorted(tmp_path.rglob("*"))
        if p.is_file()
    }
    assert after_snapshot == before_snapshot


def test_elaborates_with_parameter_overrides():
    ir = elaborate_to_ir(
        top_module="tiny_systolic_top",
        files=[str(EXAMPLE_SV)],
        parameter_overrides={"ROWS": 3, "COLS": 2, "DATA_W": 8},
    )
    assert len(ir["root"]["children"]) == 6
    row_coords = {c["arrayCoords"]["row"] for c in ir["root"]["children"]}
    col_coords = {c["arrayCoords"]["col"] for c in ir["root"]["children"]}
    assert row_coords == {0, 1, 2}
    assert col_coords == {0, 1}
