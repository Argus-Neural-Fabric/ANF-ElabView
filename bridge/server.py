"""FastAPI HTTP server exposing the ANF-ElabView pyslang Elaboration Bridge and optional static UI."""

from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Any

import pyslang
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .elaborator import elaborate_to_ir

app = FastAPI(title="ANF-ElabView pyslang Bridge", version="0.3.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Optional pre-elaborated DesignIR populated by `bridge/launcher.py` CLI
INITIAL_IR: dict[str, Any] | None = None


def set_initial_ir(ir: dict[str, Any] | None) -> None:
    global INITIAL_IR
    INITIAL_IR = ir


class ElaborateRequest(BaseModel):
    topModule: str = Field(..., min_length=1)
    filelistPath: str | None = None
    files: list[str] | None = None
    svCode: str | None = None
    defines: dict[str, str] = Field(default_factory=dict)
    parameterOverrides: dict[str, int | str] = Field(default_factory=dict)


@app.get("/api/v1/health")
def health() -> dict[str, Any]:
    return {
        "ok": True,
        "backend": "pyslang",
        "slangVersion": getattr(pyslang, "__version__", "unknown"),
    }


@app.get("/api/v1/initial")
def initial_design() -> dict[str, Any]:
    if INITIAL_IR is None:
        return {"hasInitial": False}
    return {"hasInitial": True, "design": INITIAL_IR}


def _resolve_filelist(filelist_path: str) -> list[str]:
    p = Path(filelist_path)
    if not p.exists():
        raise FileNotFoundError(f"Path not found: {filelist_path}")
    if p.suffix.lower() in (".sv", ".v", ".svh", ".vh"):
        return [str(p)]
    lines = p.read_text(encoding="utf-8", errors="replace").splitlines()
    files: list[str] = []
    for raw in lines:
        line = raw.strip()
        if not line or line.startswith("//") or line.startswith("#") or line.startswith("+"):
            continue
        candidate = Path(line)
        if not candidate.is_absolute():
            candidate = p.parent / candidate
        files.append(str(candidate))
    return files


@app.post("/api/v1/elaborate")
def elaborate(req: ElaborateRequest) -> dict[str, Any]:
    try:
        file_list: list[str] | None = None
        if req.svCode and req.svCode.strip():
            return elaborate_to_ir(
                top_module=req.topModule,
                sv_code=req.svCode,
                parameter_overrides=req.parameterOverrides,
                defines=req.defines,
            )
        if req.files:
            file_list = req.files
        elif req.filelistPath:
            file_list = _resolve_filelist(req.filelistPath)
        else:
            raise ValueError("Provide either svCode, files, or filelistPath.")

        return elaborate_to_ir(
            top_module=req.topModule,
            files=file_list,
            parameter_overrides=req.parameterOverrides,
            defines=req.defines,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def resolve_static_dir() -> Path | None:
    """Finds bundled frontend `dist/` directory in env, PyInstaller MEIPASS, or sibling repo dist."""
    env_dir = os.environ.get("ANF_ELABVIEW_STATIC_DIR")
    if env_dir:
        p = Path(env_dir)
        if p.is_dir():
            return p
    meipass = getattr(sys, "_MEIPASS", None)
    if meipass:
        p = Path(meipass) / "frontend_dist"
        if p.is_dir():
            return p
    sibling = Path(__file__).resolve().parent.parent / "dist"
    if sibling.is_dir() and (sibling / "index.html").is_file():
        return sibling
    return None


def mount_frontend_if_available() -> Path | None:
    static_dir = resolve_static_dir()
    if static_dir is not None:
        # Remove any existing root mount before mounting
        app.routes[:] = [r for r in app.routes if getattr(r, "path", None) != ""]
        app.mount("/", StaticFiles(directory=str(static_dir), html=True), name="frontend")
    return static_dir
