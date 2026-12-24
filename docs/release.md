# Release & Packaging Guide

`ANF-ElabView` ships two zero-setup distribution formats so engineers never need to install Node.js, Conda, or `pyslang` manually:

1. **Portable Executable (`anf-elabview` / `anf-elabview.exe`) — Route A**
   - Bundles the compiled React/Canvas Web UI, FastAPI server, and native `pyslang` compiler into a single executable via PyInstaller.
   - Works on local workstations **and** headless Linux EDA servers (pass `--no-browser --host 0.0.0.0 --port 8765`).
   - Optionally pre-elaborates RTL directly on startup:
     ```bash
     ./anf-elabview --top tiny_systolic_top -P ROWS=4 -P COLS=4 rtl/*.sv
     ```

2. **Single-File Offline HTML Viewer (`ANF-ElabView-Viewer.html`) — Route C**
   - Built with `vite-plugin-singlefile` — a single self-contained HTML file with zero backend dependencies.
   - Open directly in any browser to inspect built-in demos, exported Design IR v1 JSON files, and path-anchored view snapshots during architecture reviews.

## Local Build Commands

```bash
# Single-file offline viewer only
npm run build:singlefile

# Full release (Web UI dist + Single-file HTML + PyInstaller executable)
pip install -r bridge/requirements.txt pyinstaller
python release/build_portable.py
```

Outputs are written to `release-dist/`.

## Automated Releases (GitHub Actions)

Pushing a version tag (`v*`, e.g. `v0.4.0` or pre-release `v0.4.0-rc.1`) triggers [.github/workflows/release.yml](../.github/workflows/release.yml) to build and attach the artifacts below. Tags containing `-` are automatically marked as GitHub **Pre-releases**.
- `ANF-ElabView-Viewer.html`
- `anf-elabview-linux-x64`
- `anf-elabview-windows-x64.exe`

> Note: Pre-built portable executables currently target **Linux x64** and **Windows x64**. Pre-packaged macOS binaries are not currently provided; macOS users can use `ANF-ElabView-Viewer.html` or run from source.
