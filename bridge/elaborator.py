"""Elaborate SystemVerilog/Verilog sources into ANF-ElabView Design IR v1.0 using pyslang."""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from typing import Any

import pyslang

CLK_RST_RE = re.compile(r"(?:^|_)(?:clk|clock|rst|reset)(?:$|_|n$)", re.IGNORECASE)
FEEDBACK_RE = re.compile(r"(?:ready|ack|stall|fb|back|resp|bp_)", re.IGNORECASE)
GEN_INDEX_RE = re.compile(r"\[(\d+)\]")
PRIM_OUT_RE = re.compile(r"(?:^dout|^q$|^out|^rdata|sbiterr|dbiterr|locked|_o$|^valid_o)", re.IGNORECASE)
PRIM_INOUT_RE = re.compile(r"(?:^inout|_io$)", re.IGNORECASE)


def _modport_to_port_direction(modport_name: str | None) -> str:
    """Maps common SV interface modport names to left (input) / right (output) visual sides."""
    if not modport_name:
        return "input"
    low = modport_name.lower()
    if any(k in low for k in ("master", "initiator", "src", "tx", "drv", "write_m", "read_m")):
        return "output"
    return "input"


def _infer_blackbox_port_dir(port_name: str) -> str:
    if PRIM_INOUT_RE.search(port_name):
        return "inout"
    if PRIM_OUT_RE.search(port_name):
        return "output"
    return "input"


def collect_sources(
    paths: list[str],
    initial_defines: dict[str, str] | None = None,
    initial_include_dirs: list[str] | None = None,
) -> tuple[list[str], list[str], dict[str, str]]:
    """
    Strictly READ-ONLY collector accepting any mix of directories, `.f` filelists, and `.sv`/`.v` files.
    - Directories are scanned recursively and sorted with `pkg/` -> `if/` -> remaining RTL order.
    - `.f` filelists support `+incdir+<dir>`, `+define+K[=V]`, `-D K[=V]`, `-f <nested.f>`, and comments.
    Returns `(ordered_sv_files, include_dirs, merged_defines)`.
    """
    sv_files: list[str] = []
    seen_files: set[Path] = set()
    include_dirs: list[str] = list(initial_include_dirs or [])
    seen_inc: set[Path] = {Path(d).resolve() for d in include_dirs}
    defines: dict[str, str] = dict(initial_defines or {})
    visited_filelists: set[Path] = set()

    def _add_file(p: Path) -> None:
        rp = p.resolve()
        if rp not in seen_files and p.is_file():
            seen_files.add(rp)
            sv_files.append(str(p))

    def _add_inc(p: Path) -> None:
        rp = p.resolve()
        if rp not in seen_inc and p.is_dir():
            seen_inc.add(rp)
            include_dirs.append(str(p))

    def _parse_define(expr: str) -> None:
        if "=" in expr:
            k, v = expr.split("=", 1)
            defines[k.strip()] = v.strip()
        elif expr.strip():
            defines[expr.strip()] = "1"

    def _process_filelist(fl: Path) -> None:
        rfl = fl.resolve()
        if rfl in visited_filelists or not fl.is_file():
            return
        visited_filelists.add(rfl)
        base = fl.parent
        tokens = fl.read_text(encoding="utf-8", errors="replace").splitlines()
        for raw in tokens:
            # Strip // and # comments
            line = raw.split("//", 1)[0].split("#", 1)[0].strip()
            if not line:
                continue
            parts = line.split()
            i = 0
            while i < len(parts):
                tok = parts[i]
                if tok.startswith("+incdir+"):
                    for d in tok[len("+incdir+"):].split("+"):
                        if not d:
                            continue
                        cand = Path(d) if Path(d).is_absolute() else base / d
                        _add_inc(cand)
                elif tok.startswith("+define+"):
                    for d in tok[len("+define+"):].split("+"):
                        _parse_define(d)
                elif tok == "-D" and i + 1 < len(parts):
                    _parse_define(parts[i + 1])
                    i += 1
                elif tok.startswith("-D") and len(tok) > 2:
                    _parse_define(tok[2:])
                elif tok in ("-f", "-F") and i + 1 < len(parts):
                    nested = Path(parts[i + 1])
                    if not nested.is_absolute():
                        nested = base / nested
                    _process_filelist(nested)
                    i += 1
                elif tok.startswith("-"):
                    # Ignore simulator-specific flags safely
                    pass
                else:
                    cand = Path(tok) if Path(tok).is_absolute() else base / tok
                    if cand.is_dir():
                        _process_dir(cand)
                    elif cand.suffix.lower() in (".f", ".vc"):
                        _process_filelist(cand)
                    elif cand.suffix.lower() in (".sv", ".v", ".svh", ".vh"):
                        _add_file(cand)
                i += 1

    def _process_dir(d: Path) -> None:
        if not d.is_dir():
            return
        for p in sorted(d.rglob("*")):
            if not p.is_file():
                continue
            suf = p.suffix.lower()
            if suf in (".sv", ".v"):
                _add_file(p)
                _add_inc(p.parent)
            elif suf in (".svh", ".vh"):
                _add_inc(p.parent)

    for raw_path in paths:
        p = Path(raw_path)
        if not p.exists():
            raise FileNotFoundError(f"Source path not found: {raw_path}")
        if p.is_dir():
            _process_dir(p)
        elif p.suffix.lower() in (".f", ".vc"):
            _process_filelist(p)
        else:
            _add_file(p)
            _add_inc(p.parent)

    # Sort packages and interfaces ahead of RTL modules for clean elaboration order
    def _sort_key(fpath: str) -> tuple[int, str]:
        norm = fpath.replace("\\", "/").lower()
        name = Path(norm).name
        if "/pkg/" in norm or name.endswith("_pkg.sv") or name.endswith("_pkg.v"):
            return (0, norm)
        if "/if/" in norm or name.endswith("_if.sv") or name.endswith("_if.v"):
            return (1, norm)
        return (2, norm)

    sv_files.sort(key=_sort_key)
    return sv_files, include_dirs, defines


def _is_clk_or_rst(name: str) -> bool:
    return bool(CLK_RST_RE.search(name))


def _is_feedback(name: str) -> bool:
    return bool(FEEDBACK_RE.search(name))


def _direction_str(dir_val: Any) -> str:
    raw = str(dir_val).lower()
    if "inout" in raw:
        return "inout"
    if "out" in raw:
        return "output"
    return "input"


def _type_to_ir(t: Any) -> dict[str, Any]:
    """Recursively converts a pyslang Type into Elaborated Design IR v1 PortTypeRef."""
    try:
        if hasattr(t, "canonicalType"):
            canonical = t.canonicalType
        elif hasattr(t, "getCanonicalType"):
            canonical = t.getCanonicalType()
        else:
            canonical = t
    except Exception:
        canonical = t

    kind_str = str(getattr(canonical, "kind", ""))

    # Packed struct -> expandable composite Bus
    if "PackedStruct" in kind_str or "UnpackedStruct" in kind_str:
        fields: list[dict[str, Any]] = []
        width = 0
        try:
            for member in canonical:
                member_name = getattr(member, "name", "")
                member_type = getattr(member, "type", None)
                if not member_name or member_type is None:
                    continue
                ft = _type_to_ir(member_type)
                width += int(ft.get("width", 1))
                fields.append({"name": member_name, "type": ft})
        except Exception:
            pass
        type_name = getattr(t, "name", None) or getattr(canonical, "name", "struct")
        if width <= 0:
            try:
                width = max(1, int(canonical.bitWidth))
            except Exception:
                width = max(1, len(fields))
        return {
            "kind": "struct",
            "typeName": str(type_name),
            "packed": "PackedStruct" in kind_str,
            "width": width,
            "fields": fields,
        }

    # Packed array / vector
    if "PackedArray" in kind_str or "Integral" in kind_str:
        try:
            bw = int(canonical.bitWidth)
        except Exception:
            bw = 1
        if bw <= 1:
            return {"kind": "scalar", "typeName": "logic", "width": 1}
        msb = bw - 1
        lsb = 0
        try:
            r = canonical.fixedRange
            msb = int(r.left)
            lsb = int(r.right)
        except Exception:
            pass
        return {
            "kind": "vector",
            "typeName": "logic",
            "msb": msb,
            "lsb": lsb,
            "width": bw,
        }

    try:
        bw = max(1, int(canonical.bitWidth))
        if bw > 1:
            return {"kind": "vector", "typeName": str(t), "msb": bw - 1, "lsb": 0, "width": bw}
    except Exception:
        pass
    return {"kind": "scalar", "typeName": "logic", "width": 1}


def _parse_modport_directions_from_syntax(iface_def: Any, modport_name: str | None) -> dict[str, str]:
    """Extracts per-field directions (input/output/inout) from an interfaceDef's ModportDeclaration syntax."""
    dirs: dict[str, str] = {}
    if iface_def is None or not modport_name:
        return dirs
    syn = getattr(iface_def, "syntax", None)
    if syn is None:
        return dirs
    for m in getattr(syn, "members", []):
        if "ModportDeclaration" not in str(getattr(m, "kind", "")):
            continue
        text = str(m)
        # Match `modport <name> ( ... );`
        mp_match = re.search(rf"\bmodport\s+{re.escape(modport_name)}\s*\((.*?)\)", text, re.DOTALL)
        if not mp_match:
            continue
        body_text = mp_match.group(1)
        curr_dir = "input"
        for token in re.split(r"[,;\s]+", body_text.strip()):
            low = token.lower()
            if low in ("input", "output", "inout"):
                curr_dir = low
            elif low and re.match(r"^[a-zA-Z_][a-zA-Z0-9_]*$", token):
                dirs[token] = curr_dir
    return dirs


def _interface_port_to_ir(port_sym: Any) -> dict[str, Any]:
    iface_name = getattr(port_sym, "name", "iface")
    modport_name: str | None = None
    fields: list[dict[str, Any]] = []
    width = 0

    try:
        mp = getattr(port_sym, "modport", None)
        if mp is not None:
            modport_name = str(mp.name) if hasattr(mp, "name") else str(mp)
    except Exception:
        pass

    iface_def = getattr(port_sym, "interfaceDef", None)
    try:
        if iface_def is not None and getattr(iface_def, "name", None):
            iface_name = str(iface_def.name)
    except Exception:
        pass

    mp_dirs = _parse_modport_directions_from_syntax(iface_def, modport_name)

    # First try connected interface instance (rich elaborated types & ModportPort symbols)
    conn_found = False
    try:
        conn = getattr(port_sym, "connection", None)
        if conn is None and hasattr(port_sym, "getConnection"):
            conn = port_sym.getConnection()
        if conn is not None:
            iface_inst = conn[0] if isinstance(conn, tuple) else conn
            body = getattr(iface_inst, "body", None)
            if body is not None:
                # Check elaborated ModportPort directions if present
                for sym in body:
                    if str(getattr(sym, "kind", "")) == "SymbolKind.Modport" and str(getattr(sym, "name", "")) == str(modport_name):
                        for mp_sym in sym:
                            if "ModportPort" in str(getattr(mp_sym, "kind", "")):
                                mp_dirs[str(mp_sym.name)] = _direction_str(getattr(mp_sym, "direction", "input"))
                for sym in body:
                    sk = str(getattr(sym, "kind", ""))
                    if "Variable" in sk or "Net" in sk:
                        sname = getattr(sym, "name", "")
                        stype = getattr(sym, "type", None)
                        if sname and stype is not None:
                            ft = _type_to_ir(stype)
                            width += int(ft.get("width", 1))
                            field_obj: dict[str, Any] = {"name": sname, "type": ft}
                            if sname in mp_dirs:
                                field_obj["direction"] = mp_dirs[sname]
                            fields.append(field_obj)
                            conn_found = True
    except Exception:
        pass

    # Fallback for unconnected top-level interface ports: read DataDeclaration syntax from interfaceDef
    if not conn_found and iface_def is not None:
        syn = getattr(iface_def, "syntax", None)
        for m in getattr(syn, "members", []) if syn is not None else []:
            if "DataDeclaration" not in str(getattr(m, "kind", "")):
                continue
            text = str(m).strip().rstrip(";").strip()
            # Match simple `[type] [range]? <name>` declarations
            dm = re.search(r"(?:\[[^\]]+\]\s*)?([a-zA-Z_][a-zA-Z0-9_]*)$", text)
            if not dm:
                continue
            sname = dm.group(1)
            is_vec = "[" in text and ":" in text
            ft: dict[str, Any] = (
                {"kind": "vector", "typeName": "logic", "msb": 15, "lsb": 0, "width": 16}
                if is_vec
                else {"kind": "scalar", "typeName": "logic", "width": 1}
            )
            width += int(ft["width"])
            field_obj = {"name": sname, "type": ft}
            if sname in mp_dirs:
                field_obj["direction"] = mp_dirs[sname]
            fields.append(field_obj)

    if width <= 0:
        width = max(1, len(fields))
    res: dict[str, Any] = {
        "kind": "interface",
        "interfaceName": iface_name,
        "width": width,
        "fields": fields,
    }
    if modport_name:
        res["modport"] = modport_name
    return res


def _extract_source_loc(sym: Any, source_manager: Any) -> dict[str, Any] | None:
    try:
        loc = sym.location
        if not loc:
            return None
        file_name = str(source_manager.getFileName(loc))
        line = int(source_manager.getLineNumber(loc))
        col = int(source_manager.getColumnNumber(loc))
        if line <= 0:
            return None
        return {"file": file_name.replace("\\", "/"), "line": line, "col": max(1, col)}
    except Exception:
        return None


def _extract_array_coords(inst_path: str) -> dict[str, Any] | None:
    """Detects 2D generate loop indices such as `gen_row[1].gen_col[2].u_pe`."""
    matches = GEN_INDEX_RE.findall(inst_path)
    if len(matches) >= 2:
        row = int(matches[-2])
        col = int(matches[-1])
        # Build group key from parent container path before the first bracket segment
        parts = inst_path.split(".")
        group_parts = [p for p in parts[:-1] if "[" not in p]
        group_name = ".".join(group_parts) if group_parts else "grid"
        return {"group": f"{group_name}_grid", "row": row, "col": col}
    return None


def _walk_body_children(
    body: Any,
    parent_path: str,
    prefix_segs: list[str],
    out: list[tuple[Any, str, str, bool]],
) -> None:
    """Recursively gathers child ModuleInstance and UninstantiatedDef (blackbox) symbols."""
    for member in body:
        mk = str(getattr(member, "kind", ""))
        if mk == "SymbolKind.Instance" and getattr(member, "isModule", False):
            mname = str(member.name)
            rel_name = ".".join(prefix_segs + [mname]) if prefix_segs else mname
            full_path = f"{parent_path}.{rel_name}"
            out.append((member, rel_name, full_path, False))
        elif mk == "SymbolKind.UninstantiatedDef":
            mname = str(getattr(member, "name", "") or getattr(member, "definitionName", "prim"))
            rel_name = ".".join(prefix_segs + [mname]) if prefix_segs else mname
            full_path = f"{parent_path}.{rel_name}"
            out.append((member, rel_name, full_path, True))
        elif mk == "SymbolKind.GenerateBlock":
            if getattr(member, "isUninstantiated", False):
                continue
            bname = str(getattr(member, "name", "") or "")
            next_prefix = prefix_segs + ([bname] if bname else [])
            _walk_body_children(member, parent_path, next_prefix, out)
        elif mk == "SymbolKind.GenerateBlockArray":
            bname = str(getattr(member, "name", "") or "gen")
            for idx, entry in enumerate(getattr(member, "entries", [])):
                if getattr(entry, "isUninstantiated", False):
                    continue
                arr_idx = getattr(entry, "arrayIndex", None)
                idx_str = str(arr_idx.value) if arr_idx is not None and hasattr(arr_idx, "value") else str(idx)
                seg = f"{bname}[{idx_str}]"
                _walk_body_children(entry, parent_path, prefix_segs + [seg], out)


def _format_expr_net_key(expr_str: str) -> str:
    clean = re.sub(r"\s+", "", expr_str)
    # Strip trailing constant part-selects? Keep indices so grid[0][1] stays distinct from grid[0][2]!
    return clean


def _expr_to_net_name(expr: Any) -> str:
    """Recursively converts a pyslang Expression into a canonical net name with resolved constant indices."""
    if expr is None:
        return ""
    ek = str(getattr(expr, "kind", ""))

    # Output port connections in slang are wrapped in AssignmentExpression (lhs = empty)
    if ek == "ExpressionKind.Assignment":
        return _expr_to_net_name(getattr(expr, "left", None))

    if ek in ("ExpressionKind.NamedValue", "ExpressionKind.HierarchicalValue", "ExpressionKind.ArbitrarySymbol"):
        sym = getattr(expr, "symbol", None)
        if sym is not None and getattr(sym, "name", None):
            return str(sym.name)

    if ek == "ExpressionKind.ElementSelect":
        base = _expr_to_net_name(getattr(expr, "value", None))
        sel = getattr(expr, "selector", None)
        idx_str = ""
        if sel is not None:
            try:
                const_val = getattr(sel, "constant", None)
                if const_val is not None:
                    idx_str = str(const_val.value) if hasattr(const_val, "value") else str(const_val)
            except Exception:
                pass
            if not idx_str and getattr(sel, "syntax", None) is not None:
                idx_str = str(sel.syntax).strip()
        if base:
            return f"{base}[{idx_str}]"

    if ek == "ExpressionKind.MemberAccess":
        base = _expr_to_net_name(getattr(expr, "value", None))
        mem = getattr(expr, "member", None)
        mname = str(getattr(mem, "name", "")) if mem is not None else ""
        if base and mname:
            return f"{base}.{mname}"

    if ek == "ExpressionKind.RangeSelect":
        base = _expr_to_net_name(getattr(expr, "value", None))
        left = getattr(expr, "left", None)
        right = getattr(expr, "right", None)
        try:
            lv = getattr(left, "constant", left)
            rv = getattr(right, "constant", right)
            if base:
                return f"{base}[{lv}:{rv}]"
        except Exception:
            pass

    if ek == "ExpressionKind.Conversion":
        return _expr_to_net_name(getattr(expr, "operand", None))

    syn = getattr(expr, "syntax", None)
    if syn is not None:
        return str(syn)
    return str(expr)


def _collect_port_connections(
    inst: Any,
    inst_path: str,
    parent_path: str | None,
    net_map: dict[str, dict[str, Any]],
) -> None:
    if parent_path is None:
        return
    conns = getattr(inst, "portConnections", None)
    if conns is None and hasattr(inst, "getPortConnections"):
        conns = inst.getPortConnections()
    if not conns:
        return

    for pc in conns:
        port_sym = getattr(pc, "port", None)
        if port_sym is None:
            continue
        port_name = str(getattr(port_sym, "name", ""))
        if not port_name:
            continue

        pk = str(getattr(port_sym, "kind", ""))
        direction = "input"
        bit_width = 1
        type_name: str | None = None

        if "InterfacePort" in pk:
            ip = _interface_port_to_ir(port_sym)
            bit_width = int(ip["width"])
            type_name = (
                f"{ip['interfaceName']}.{ip['modport']}"
                if ip.get("modport")
                else ip["interfaceName"]
            )
            direction = _modport_to_port_direction(ip.get("modport"))
        elif "Port" in pk:
            direction = _direction_str(getattr(port_sym, "direction", "input"))
            pt = getattr(port_sym, "type", None)
            if pt is not None:
                ir_t = _type_to_ir(pt)
                bit_width = int(ir_t["width"])
                if ir_t["kind"] in ("struct", "interface"):
                    type_name = str(ir_t.get("typeName") or ir_t.get("interfaceName"))

        # Determine connected net expression string (pyslang 12 uses `.expression` property)
        expr = getattr(pc, "expression", None)
        if expr is None and hasattr(pc, "getExpression"):
            expr = pc.getExpression()
        expr_text = _expr_to_net_name(expr) if expr is not None else ""

        if not expr_text:
            try:
                iface_conn = getattr(pc, "ifaceConn", None)
                if iface_conn is None and hasattr(pc, "getIfaceConn"):
                    iface_conn = pc.getIfaceConn()
                if iface_conn is not None:
                    expr_text = str(getattr(iface_conn, "name", ""))
            except Exception:
                pass

        if not expr_text:
            continue

        net_name = _format_expr_net_key(expr_text)
        # Skip literal constants (e.g. 1'b0, '0)
        if re.match(r"^(?:\d*'[bhdBoOxX]?[0-9a-fA-F_xXzZ]+|\d+)$", net_name):
            continue

        net_path = f"{parent_path}.{net_name}"
        entry = net_map.get(net_path)
        if entry is None:
            entry = {
                "path": net_path,
                "name": net_name,
                "kind": "signal",
                "bitWidth": max(1, bit_width),
                "endpoints": [],
            }
            if type_name:
                entry["typeName"] = type_name
            if _is_clk_or_rst(net_name) or _is_clk_or_rst(port_name):
                entry["isClockOrReset"] = True
            if _is_feedback(net_name) or _is_feedback(port_name):
                entry["isFeedbackHint"] = True
            net_map[net_path] = entry

        ep = {"modulePath": inst_path, "portName": port_name, "direction": direction}
        if ep not in entry["endpoints"]:
            entry["endpoints"].append(ep)


def _convert_uninstantiated(
    ud: Any,
    rel_name: str,
    inst_path: str,
    parent_path: str | None,
    source_manager: Any,
    net_map: dict[str, dict[str, Any]],
    blackbox_defs: list[str],
) -> dict[str, Any]:
    """Converts an unresolved vendor primitive (`UninstantiatedDefSymbol`) into a blackbox leaf node."""
    def_name = str(getattr(ud, "definitionName", "blackbox"))
    if def_name not in blackbox_defs:
        blackbox_defs.append(def_name)

    port_names = list(getattr(ud, "portNames", []) or [])
    port_conns = list(getattr(ud, "portConnections", []) or [])
    ports: list[dict[str, Any]] = []

    for idx, pconn in enumerate(port_conns):
        pname = str(port_names[idx]) if idx < len(port_names) and port_names[idx] else f"p{idx}"
        pdir = _infer_blackbox_port_dir(pname)
        port_obj: dict[str, Any] = {
            "name": pname,
            "direction": pdir,
            "type": {"kind": "scalar", "typeName": "logic", "width": 1},
        }
        if _is_clk_or_rst(pname):
            port_obj["isClockOrReset"] = True
        ports.append(port_obj)

        if parent_path is None:
            continue
        inner_expr = getattr(pconn, "expr", pconn)
        expr_text = _expr_to_net_name(inner_expr) if inner_expr is not None else ""
        net_name = _format_expr_net_key(expr_text)
        if not net_name or re.match(r"^(?:\d*'[bhdBoOxX]?[0-9a-fA-F_xXzZ]+|\d+)$", net_name):
            continue
        net_path = f"{parent_path}.{net_name}"
        entry = net_map.get(net_path)
        if entry is None:
            entry = {
                "path": net_path,
                "name": net_name,
                "kind": "signal",
                "bitWidth": 1,
                "endpoints": [],
            }
            if _is_clk_or_rst(net_name) or _is_clk_or_rst(pname):
                entry["isClockOrReset"] = True
            net_map[net_path] = entry
        ep = {"modulePath": inst_path, "portName": pname, "direction": pdir}
        if ep not in entry["endpoints"]:
            entry["endpoints"].append(ep)

    node: dict[str, Any] = {
        "path": inst_path,
        "name": rel_name,
        "moduleName": def_name,
        "isBlackbox": True,
        "params": [],
        "ports": ports,
        "children": [],
    }
    loc = _extract_source_loc(ud, source_manager)
    if loc is not None:
        node["sourceLoc"] = loc
    return node


def _convert_instance(
    inst: Any,
    rel_name: str,
    inst_path: str,
    parent_path: str | None,
    source_manager: Any,
    net_map: dict[str, dict[str, Any]],
    blackbox_defs: list[str],
) -> dict[str, Any]:
    body = inst.body
    module_name = str(getattr(body, "name", inst.name))

    params: list[dict[str, Any]] = []
    ports: list[dict[str, Any]] = []

    for member in body:
        mk = str(getattr(member, "kind", ""))
        if mk == "SymbolKind.Parameter":
            pname = str(getattr(member, "name", ""))
            if not pname:
                continue
            val: Any = ""
            try:
                cv = member.value
                val = int(cv.value) if hasattr(cv, "value") and isinstance(cv.value, int) else str(cv)
            except Exception:
                pass
            params.append(
                {
                    "name": pname,
                    "value": val,
                    "defaultValue": val,
                    "overridden": bool(getattr(member, "isOverridden", False)),
                }
            )
        elif mk == "SymbolKind.Port":
            pname = str(getattr(member, "name", ""))
            if not pname:
                continue
            direction = _direction_str(getattr(member, "direction", "input"))
            pt = getattr(member, "type", None)
            ir_type = _type_to_ir(pt) if pt is not None else {"kind": "scalar", "width": 1}
            port_obj: dict[str, Any] = {"name": pname, "direction": direction, "type": ir_type}
            if _is_clk_or_rst(pname):
                port_obj["isClockOrReset"] = True
            ports.append(port_obj)
        elif mk == "SymbolKind.InterfacePort":
            pname = str(getattr(member, "name", ""))
            if not pname:
                continue
            ip_ir = _interface_port_to_ir(member)
            ports.append(
                {
                    "name": pname,
                    "direction": _modport_to_port_direction(ip_ir.get("modport")),
                    "type": ip_ir,
                }
            )

    _collect_port_connections(inst, inst_path, parent_path, net_map)

    child_tuples: list[tuple[Any, str, str, bool]] = []
    _walk_body_children(body, inst_path, [], child_tuples)
    children = [
        _convert_uninstantiated(c_inst, c_rel, c_path, inst_path, source_manager, net_map, blackbox_defs)
        if is_bb
        else _convert_instance(c_inst, c_rel, c_path, inst_path, source_manager, net_map, blackbox_defs)
        for c_inst, c_rel, c_path, is_bb in child_tuples
    ]

    # Record continuous assign aliases inside this container (e.g. `assign out_pkt = grid[0][COLS];`)
    assign_pairs: list[tuple[str, str]] = []
    for member in body:
        if "ContinuousAssign" in str(getattr(member, "kind", "")):
            asgn = getattr(member, "assignment", None)
            if asgn is None:
                continue
            lhs = _format_expr_net_key(_expr_to_net_name(getattr(asgn, "left", None)))
            rhs = _format_expr_net_key(_expr_to_net_name(getattr(asgn, "right", None)))
            if lhs and rhs and lhs != rhs:
                assign_pairs.append((lhs, rhs))

    # Attach top-level pass-through connections for matching port names AND continuous assign aliases
    parent_port_map = {p["name"]: p["direction"] for p in ports}
    alias_to_port: dict[str, tuple[str, str]] = {}
    for lhs, rhs in assign_pairs:
        lhs_base = lhs.split("[")[0]
        rhs_base = rhs.split("[")[0]
        if lhs_base in parent_port_map:
            alias_to_port[rhs] = (lhs_base, parent_port_map[lhs_base])
        elif rhs_base in parent_port_map:
            alias_to_port[lhs] = (rhs_base, parent_port_map[rhs_base])

    for net in net_map.values():
        if net["path"].startswith(f"{inst_path}."):
            net_base = net["name"].split("[")[0]
            if net_base in parent_port_map:
                ep = {
                    "modulePath": inst_path,
                    "portName": net_base,
                    "direction": parent_port_map[net_base],
                }
                if ep not in net["endpoints"]:
                    net["endpoints"].insert(0, ep)
            elif net["name"] in alias_to_port:
                pname, pdir = alias_to_port[net["name"]]
                ep = {
                    "modulePath": inst_path,
                    "portName": pname,
                    "direction": pdir,
                }
                if ep not in net["endpoints"]:
                    net["endpoints"].append(ep)

    # Synthesize parameter inheritance nets (`kind: 'param'`) linking shared parent->child params
    parent_param_names = {p["name"] for p in params}
    for pname in sorted(parent_param_names):
        child_eps: list[dict[str, str]] = []
        for child in children:
            if any(cp["name"] == pname for cp in child["params"]):
                child_eps.append(
                    {"modulePath": child["path"], "portName": pname, "direction": "param"}
                )
        if child_eps:
            param_net_path = f"{inst_path}.param.{pname}"
            net_map[param_net_path] = {
                "path": param_net_path,
                "name": pname,
                "kind": "param",
                "bitWidth": 32,
                "endpoints": [
                    {"modulePath": inst_path, "portName": pname, "direction": "param"},
                    *child_eps,
                ],
            }

    node: dict[str, Any] = {
        "path": inst_path,
        "name": rel_name,
        "moduleName": module_name,
        "params": params,
        "ports": ports,
        "children": children,
    }
    coords = _extract_array_coords(inst_path)
    if coords is not None:
        node["arrayCoords"] = coords
    loc = _extract_source_loc(body, source_manager)
    if loc is not None:
        node["sourceLoc"] = loc
    return node


def elaborate_to_ir(
    *,
    top_module: str | None = None,
    files: list[str] | None = None,
    sv_code: str | None = None,
    parameter_overrides: dict[str, int | str] | None = None,
    defines: dict[str, str] | None = None,
    include_dirs: list[str] | None = None,
) -> dict[str, Any]:
    """Strictly READ-ONLY elaboration of SV files/dirs/filelists or inline code with pyslang."""
    overrides = parameter_overrides or {}
    sources: dict[str, dict[str, str]] = {}

    resolved_files: list[str] = []
    merged_inc_dirs: list[str] = list(include_dirs or [])
    merged_defines: dict[str, str] = dict(defines or {})

    if files:
        resolved_files, merged_inc_dirs, merged_defines = collect_sources(
            files,
            initial_defines=merged_defines,
            initial_include_dirs=merged_inc_dirs,
        )

    bag = pyslang.Bag()
    comp_opts_cls = getattr(pyslang, "CompilationOptions", None) or pyslang.ast.CompilationOptions
    comp_cls = getattr(pyslang, "Compilation", None) or pyslang.ast.Compilation
    pp_opts_cls = getattr(pyslang, "PreprocessorOptions", None) or pyslang.parsing.PreprocessorOptions
    syntax_tree_cls = getattr(pyslang, "SyntaxTree", None) or pyslang.syntax.SyntaxTree

    comp_opts = comp_opts_cls()
    if top_module:
        comp_opts.topModules = {top_module}
    if overrides:
        comp_opts.paramOverrides = [f"{k}={v}" for k, v in overrides.items()]
    bag.compilationOptions = comp_opts

    pp_opts = pp_opts_cls()
    if merged_defines:
        pp_opts.predefines = [f"{k}={v}" for k, v in merged_defines.items()]
    if merged_inc_dirs:
        pp_opts.additionalIncludePaths = merged_inc_dirs
    bag.preprocessorOptions = pp_opts

    sm = pyslang.SourceManager()
    trees: list[Any] = []

    if sv_code is not None and sv_code.strip():
        virtual_name = "inline_input.sv"
        trees.append(syntax_tree_cls.fromText(sv_code, sm, virtual_name, "", bag))
        sources[virtual_name] = {
            "path": virtual_name,
            "language": "systemverilog",
            "content": sv_code,
        }
    elif resolved_files:
        for fpath in resolved_files:
            p = Path(fpath)
            norm_path = str(p).replace("\\", "/")
            text = p.read_text(encoding="utf-8", errors="replace")
            trees.append(syntax_tree_cls.fromFile(str(p), sm, bag))
            sources[norm_path] = {
                "path": norm_path,
                "language": "systemverilog" if p.suffix.lower() in (".sv", ".svh") else "verilog",
                "content": text,
            }
    else:
        raise ValueError("Provide either `files` or `sv_code` to elaborate.")

    compilation = comp_cls(bag)
    for tree in trees:
        compilation.addSyntaxTree(tree)

    root_sym = compilation.getRoot()
    top_instances = list(root_sym.topInstances)
    if not top_instances:
        raise ValueError("No top-level module instance found during elaboration.")

    selected_top = top_instances[0]
    if top_module:
        for ti in top_instances:
            if str(ti.name) == top_module or str(ti.body.name) == top_module:
                selected_top = ti
                break

    top_path = str(selected_top.name)
    net_map: dict[str, dict[str, Any]] = {}
    blackbox_defs: list[str] = []
    root_node = _convert_instance(selected_top, top_path, top_path, None, sm, net_map, blackbox_defs)

    # Collect lightweight diagnostic summary (never fails elaboration on warnings/blackboxes)
    diags = compilation.getAllDiagnostics()
    error_count = sum(1 for i in range(len(diags)) if diags[i].isError())
    warning_count = len(diags) - error_count

    # Build module port-type lookup to synthesize `busMembers` for composite struct/interface nets
    mod_port_types: dict[str, dict[str, dict[str, Any]]] = {}

    def _index_ports(m: dict[str, Any]) -> None:
        mod_port_types[m["path"]] = {p["name"]: p["type"] for p in m.get("ports", [])}
        for ch in m.get("children", []):
            _index_ports(ch)

    _index_ports(root_node)

    # Keep nets with >= 2 endpoints and synthesize `busMembers` for struct/interface nets
    nets: list[dict[str, Any]] = []
    for n in net_map.values():
        if len(n["endpoints"]) < 2:
            continue
        if n["kind"] == "signal" and not n.get("busMembers"):
            field_specs: dict[str, dict[str, Any]] = {}
            for ep in n["endpoints"]:
                ptype = mod_port_types.get(ep["modulePath"], {}).get(ep["portName"])
                if ptype and ptype.get("kind") in ("struct", "interface"):
                    for f in ptype.get("fields", []):
                        fname = f.get("name")
                        if fname and fname not in field_specs:
                            field_specs[fname] = f
            if field_specs:
                members: list[dict[str, Any]] = []
                for fname, fobj in field_specs.items():
                    ftype = fobj.get("type", {})
                    m_eps = []
                    for ep in n["endpoints"]:
                        ptype = mod_port_types.get(ep["modulePath"], {}).get(ep["portName"])
                        if ptype and ptype.get("kind") in ("struct", "interface"):
                            if any(pf.get("name") == fname for pf in ptype.get("fields", [])):
                                m_eps.append(
                                    {
                                        "modulePath": ep["modulePath"],
                                        "portName": ep["portName"],
                                        "fieldPath": fname,
                                        "direction": fobj.get("direction") or ep.get("direction", "input"),
                                    }
                                )
                    if len(m_eps) >= 2:
                        member_obj: dict[str, Any] = {
                            "path": f"{n['path']}.{fname}",
                            "name": f"{n['name']}.{fname}",
                            "kind": "signal",
                            "bitWidth": max(1, int(ftype.get("width", 1))),
                            "endpoints": m_eps,
                        }
                        if ftype.get("kind") in ("struct", "interface"):
                            member_obj["typeName"] = ftype.get("typeName") or ftype.get("interfaceName")
                        members.append(member_obj)
                if members:
                    n["busMembers"] = members
        nets.append(n)

    return {
        "schemaVersion": "1.0",
        "designName": f"{top_path} (pyslang)",
        "topPath": top_path,
        "parameterOverrides": overrides,
        "root": root_node,
        "nets": nets,
        "sources": sources,
        "metadata": {
            "generator": f"pyslang {getattr(pyslang, '__version__', 'unknown')}",
            "description": f"Elaborated directly from SystemVerilog via pyslang for top module '{top_path}'",
            "diagnostics": {
                "errorCount": error_count,
                "warningCount": warning_count,
                "blackboxCount": len(blackbox_defs),
                "blackboxes": blackbox_defs,
            },
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Elaborate SV/V files, directories, or .f filelists into ANF-ElabView Design IR v1.0 (read-only)")
    parser.add_argument("files", nargs="+", help="SystemVerilog / Verilog source files, directories, or .f filelists")
    parser.add_argument("--top", dest="top_module", required=False, help="Top module name")
    parser.add_argument("-o", "--output", dest="output", required=True, help="Output JSON file path")
    parser.add_argument("-P", dest="params", action="append", default=[], help="Parameter override NAME=VALUE (repeatable)")
    parser.add_argument("-D", dest="defines", action="append", default=[], help="Preprocessor define NAME[=VALUE] (repeatable)")
    parser.add_argument("-I", dest="incdirs", action="append", default=[], help="Additional include directory (repeatable)")
    args = parser.parse_args()

    overrides: dict[str, int | str] = {}
    for item in args.params:
        if "=" in item:
            k, v = item.split("=", 1)
            try:
                overrides[k.strip()] = int(v.strip())
            except ValueError:
                overrides[k.strip()] = v.strip()

    defines: dict[str, str] = {}
    for item in args.defines:
        if "=" in item:
            k, v = item.split("=", 1)
            defines[k.strip()] = v.strip()
        elif item.strip():
            defines[item.strip()] = "1"

    ir = elaborate_to_ir(
        top_module=args.top_module,
        files=args.files,
        parameter_overrides=overrides,
        defines=defines,
        include_dirs=args.incdirs,
    )
    Path(args.output).write_text(json.dumps(ir, indent=2), encoding="utf-8")
    diag = ir["metadata"]["diagnostics"]
    print(f"Wrote Elaborated Design IR v1.0 to {args.output} ({len(ir['nets'])} nets, {diag['blackboxCount']} blackboxes)")


if __name__ == "__main__":
    main()
