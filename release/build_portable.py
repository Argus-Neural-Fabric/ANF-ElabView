"""Build portable ANF-ElabView executable (Route A) and single-file offline HTML viewer (Route C)."""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RELEASE_DIR = ROOT / "release-dist"
DIST_DIR = ROOT / "dist"
SINGLEFILE_HTML = ROOT / "dist-singlefile" / "index.html"


def run(cmd: list[str], cwd: Path = ROOT) -> None:
    print(f"> {' '.join(cmd)}")
    subprocess.run(cmd, cwd=str(cwd), check=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Build ANF-ElabView release artifacts")
    parser.add_argument("--skip-frontend", action="store_true", help="Reuse existing dist/ and dist-singlefile/")
    parser.add_argument("--skip-exe", action="store_true", help="Only build frontend & single-file HTML viewer")
    args = parser.parse_args()

    RELEASE_DIR.mkdir(parents=True, exist_ok=True)

    if not args.skip_frontend:
        npm_cmd = "npm.cmd" if os.name == "nt" else "npm"
        run([npm_cmd, "run", "build"])
        run([npm_cmd, "run", "build:singlefile"])

    if SINGLEFILE_HTML.is_file():
        target_html = RELEASE_DIR / "ANF-ElabView-Viewer.html"
        shutil.copy2(SINGLEFILE_HTML, target_html)
        print(f"Copied offline viewer -> {target_html}")

    if args.skip_exe:
        return

    if not (DIST_DIR / "index.html").is_file():
        raise FileNotFoundError(f"Missing frontend dist at {DIST_DIR}. Run without --skip-frontend first.")

    sep = ";" if os.name == "nt" else ":"
    add_data = f"{DIST_DIR}{sep}frontend_dist"

    pyinstaller_cmd = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--clean",
        "--onefile",
        "--name",
        "anf-elabview",
        "--distpath",
        str(RELEASE_DIR),
        "--workpath",
        str(ROOT / "build" / "pyinstaller"),
        "--specpath",
        str(ROOT / "build"),
        "--paths",
        str(ROOT),
        "--add-data",
        add_data,
        "--collect-all",
        "pyslang",
        "--collect-all",
        "nanobind_backend",
        "--hidden-import",
        "uvicorn.logging",
        "--hidden-import",
        "uvicorn.loops.auto",
        "--hidden-import",
        "uvicorn.protocols.http.auto",
        "--hidden-import",
        "uvicorn.protocols.websockets.auto",
        "--hidden-import",
        "uvicorn.lifespan.on",
        str(ROOT / "bridge" / "launcher.py"),
    ]
    run(pyinstaller_cmd)
    print(f"Built portable executable in {RELEASE_DIR}")


if __name__ == "__main__":
    main()
