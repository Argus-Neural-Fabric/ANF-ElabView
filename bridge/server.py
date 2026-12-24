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

app = FastAPI(title="ANF-ElabView pyslang Bridge", version="0.4.0-rc.2")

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
    includeDirs: list[str] = Field(default_factory=list)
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


@app.post("/api/v1/elaborate")
def elaborate(req: ElaborateRequest) -> dict[str, Any]:
    try:
        if req.svCode and req.svCode.strip():
            return elaborate_to_ir(
                top_module=req.topModule,
                sv_code=req.svCode,
                parameter_overrides=req.parameterOverrides,
                defines=req.defines,
                include_dirs=req.includeDirs,
            )
        input_paths: list[str]
        if req.files:
            input_paths = req.files
        elif req.filelistPath:
            input_paths = [req.filelistPath]
        else:
            raise ValueError("Provide either svCode, files, or filelistPath (file, .f, or directory).")

        return elaborate_to_ir(
            top_module=req.topModule,
            files=input_paths,
            parameter_overrides=req.parameterOverrides,
            defines=req.defines,
            include_dirs=req.includeDirs,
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
