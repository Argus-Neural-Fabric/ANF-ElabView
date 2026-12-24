"""Portable CLI launcher for ANF-ElabView (embedded Web UI + pyslang SV Bridge)."""

from __future__ import annotations

import argparse
import threading
import time
import webbrowser
from typing import Any

import uvicorn

from bridge.elaborator import elaborate_to_ir
from bridge.server import app, mount_frontend_if_available, set_initial_ir


def _parse_overrides(items: list[str]) -> dict[str, int | str]:
    overrides: dict[str, int | str] = {}
    for item in items:
        if "=" not in item:
            continue
        k, v = item.split("=", 1)
        k = k.strip()
        v = v.strip()
        try:
            overrides[k] = int(v)
        except ValueError:
            overrides[k] = v
    return overrides


def _open_browser_later(url: str, delay: float = 0.8) -> None:
    def _worker() -> None:
        time.sleep(delay)
        try:
            webbrowser.open(url)
        except Exception:
            pass

    threading.Thread(target=_worker, daemon=True).start()


def main() -> None:
    parser = argparse.ArgumentParser(
        prog="anf-elabview",
        description="ANF-ElabView portable RTL visualization server with embedded pyslang",
    )
    parser.add_argument("files", nargs="*", help="Optional SystemVerilog/Verilog files to elaborate on startup")
    parser.add_argument("--top", dest="top_module", default=None, help="Top module name")
    parser.add_argument("-P", dest="params", action="append", default=[], help="Parameter override NAME=VALUE")
    parser.add_argument("--host", default="127.0.0.1", help="Bind address (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8765, help="Port number (default: 8765)")
    parser.add_argument("--no-browser", action="store_true", help="Do not open a web browser automatically")
    args = parser.parse_args()

    if args.files:
        overrides: dict[str, Any] = _parse_overrides(args.params)
        ir = elaborate_to_ir(
            top_module=args.top_module,
            files=args.files,
            parameter_overrides=overrides,
        )
        set_initial_ir(ir)
        print(f"Pre-elaborated '{ir['designName']}' ({len(ir['nets'])} nets)")

    static_dir = mount_frontend_if_available()
    url = f"http://{args.host}:{args.port}/"
    print(f"ANF-ElabView serving at {url}")
    if static_dir:
        print(f"Embedded Web UI: {static_dir}")
    else:
        print("Running in API-only bridge mode (no frontend dist/ found)")

    if not args.no_browser:
        _open_browser_later(url)

    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
