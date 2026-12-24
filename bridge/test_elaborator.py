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
