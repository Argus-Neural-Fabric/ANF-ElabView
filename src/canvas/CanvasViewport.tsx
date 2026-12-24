import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import type { LayoutResult } from '../layout/types';
import { useAppStore } from '../state/store';
import {
  computeCenterOnRectCamera,
  computeFitCamera,
  screenToWorld,
  zoomAtPoint,
  type Camera,
} from './camera';
import { hitTest, resolveColumnDropTarget, type DropTarget } from './hitTest';
import { renderCanvas } from './renderer';

interface CanvasViewportProps {
  layout: LayoutResult;
}

interface ActivePointerInteraction {
  mode: 'pan' | 'drag-modules';
  startScreenX: number;
  startScreenY: number;
  startWorldX: number;
  startWorldY: number;
  startPanX: number;
  startPanY: number;
  didMove: boolean;
  containerPath?: string;
  movingPaths: string[];
  dropTarget: DropTarget | null;
}

export function CanvasViewport({ layout }: CanvasViewportProps) {
  const { state, dispatch } = useAppStore();
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [size, setSize] = useState({ width: 900, height: 600 });
  const [camera, setCamera] = useState<Camera>({ panX: 60, panY: 60, zoom: 0.7 });
  const [cursorStyle, setCursorStyle] = useState<string>('default');

  const interactionRef = useRef<ActivePointerInteraction | null>(null);
  const spacePressedRef = useRef(false);
  const dragRenderRef = useRef<{
    movingPaths: Set<string>;
    offsetX: number;
    offsetY: number;
    dropTarget: DropTarget | null;
  } | null>(null);
  const [dragTick, setDragTick] = useState(0);

  // Track container dimensions for HiDPI sizing
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(200, Math.floor(entry.contentRect.width));
        const h = Math.max(200, Math.floor(entry.contentRect.height));
        setSize({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Auto-fit when requested (initial load, demo switch, Fit button, parameter re-elaboration)
  useEffect(() => {
    if (size.width <= 0 || size.height <= 0) return;
    setCamera(computeFitCamera(layout.bounds, size.width, size.height, 44));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.fitRequestId, size.width > 0 && size.height > 0]);

  // Center on module requested by Hierarchy Sidebar
  useEffect(() => {
    if (!state.focusModuleRequest) return;
    const node = layout.nodeByPath.get(state.focusModuleRequest.path);
    if (!node) return;
    setCamera((prev) =>
      computeCenterOnRectCamera(node.rect, size.width, size.height, prev.zoom)
    );
  }, [state.focusModuleRequest, layout.nodeByPath, size.width, size.height]);

  // Keyboard shortcuts (Esc clears highlight/menu/selection, Space enables pan)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (e.code === 'Space' && !inInput) {
        spacePressedRef.current = true;
        setCursorStyle('grab');
      }
      if (e.key === 'Escape') {
        dispatch({ type: 'CLOSE_CONTEXT_MENU' });
        dispatch({ type: 'CLOSE_META_PROMPT' });
        if (state.highlight.modules.size > 0 || state.highlight.nets.size > 0) {
          dispatch({ type: 'CLEAR_HIGHLIGHT' });
        } else {
          dispatch({ type: 'CLEAR_SELECTION' });
        }
      }
      if ((e.key === 'f' || e.key === 'F') && !inInput && !e.ctrlKey && !e.metaKey) {
        dispatch({ type: 'REQUEST_FIT' });
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spacePressedRef.current = false;
        setCursorStyle('default');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [dispatch, state.highlight.modules.size, state.highlight.nets.size]);

  // Redraw Canvas 2D cleanly on state/camera/layout changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(size.width * dpr);
    canvas.height = Math.round(size.height * dpr);
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    renderCanvas(ctx, {
      layout,
      camera,
      width: size.width,
      height: size.height,
      theme: state.theme,
      selection: state.selection,
      highlight: state.highlight,
      hover: state.hover,
      customColors: state.viewState.customColors,
      dragState: dragRenderRef.current,
    });
  }, [
    layout,
    camera,
    size,
    state.theme,
    state.selection,
    state.highlight,
    state.hover,
    state.viewState.customColors,
    dragTick,
  ]);

  const getLocalCoords = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { sx: 0, sy: 0 };
    return { sx: clientX - rect.left, sy: clientY - rect.top };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button === 2) return; // Right-click handled by onContextMenu
    dispatch({ type: 'CLOSE_CONTEXT_MENU' });

    const { sx, sy } = getLocalCoords(e.clientX, e.clientY);
    const worldPt = screenToWorld(sx, sy, camera);
    const hit = hitTest(worldPt, layout, camera.zoom);

    // Middle click or Space+drag always pans
    if (e.button === 1 || spacePressedRef.current || !hit) {
      interactionRef.current = {
        mode: 'pan',
        startScreenX: sx,
        startScreenY: sy,
        startWorldX: worldPt.x,
        startWorldY: worldPt.y,
        startPanX: camera.panX,
        startPanY: camera.panY,
        didMove: false,
        movingPaths: [],
        dropTarget: null,
      };
      setCursorStyle('grabbing');
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    // Immediate button hits
    if (hit.kind === 'collapse-btn') {
      dispatch({ type: 'TOGGLE_COLLAPSE', path: hit.node.path });
      return;
    }
    if (hit.kind === 'bus-toggle' && hit.pin.busKey) {
      dispatch({ type: 'TOGGLE_BUS', busKey: hit.pin.busKey });
      return;
    }
    if (hit.kind === 'param-pill') {
      dispatch({ type: 'SELECT_MODULE', path: hit.node.path, additive: false });
      return;
    }
    if (hit.kind === 'port' && hit.pin.isBus && hit.pin.busKey) {
      dispatch({ type: 'TOGGLE_BUS', busKey: hit.pin.busKey });
      return;
    }

    const additive = e.ctrlKey || e.metaKey;

    if (hit.kind === 'wire') {
      dispatch({ type: 'SELECT_NET', path: hit.wire.netPath, additive });
      return;
    }
    if (hit.kind === 'terminal') {
      dispatch({ type: 'SELECT_NET', path: hit.terminal.netPath, additive });
      return;
    }
    if (hit.kind === 'module') {
      const clickedPath = hit.node.path;
      const alreadySelected = state.selection.modules.includes(clickedPath);
      if (additive || !alreadySelected) {
        dispatch({ type: 'SELECT_MODULE', path: clickedPath, additive });
      }

      // Prepare constrained column drag if module has a parent container
      if (hit.node.parentPath) {
        const siblings = (
          alreadySelected && !additive ? state.selection.modules : [clickedPath]
        ).filter((mp) => layout.nodeByPath.get(mp)?.parentPath === hit.node.parentPath);

        interactionRef.current = {
          mode: 'drag-modules',
          startScreenX: sx,
          startScreenY: sy,
          startWorldX: worldPt.x,
          startWorldY: worldPt.y,
          startPanX: camera.panX,
          startPanY: camera.panY,
          didMove: false,
          containerPath: hit.node.parentPath,
          movingPaths: siblings,
          dropTarget: null,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { sx, sy } = getLocalCoords(e.clientX, e.clientY);
    const active = interactionRef.current;

    if (active) {
      const dxScreen = sx - active.startScreenX;
      const dyScreen = sy - active.startScreenY;
      if (Math.hypot(dxScreen, dyScreen) > 4) active.didMove = true;

      if (active.mode === 'pan') {
        setCamera((prev) => ({
          ...prev,
          panX: active.startPanX + dxScreen,
          panY: active.startPanY + dyScreen,
        }));
        return;
      }

      if (active.mode === 'drag-modules' && active.didMove && active.containerPath) {
        const worldPt = screenToWorld(sx, sy, camera);
        const dropTarget = resolveColumnDropTarget(worldPt, active.containerPath, layout);
        active.dropTarget = dropTarget;
        dragRenderRef.current = {
          movingPaths: new Set(active.movingPaths),
          offsetX: worldPt.x - active.startWorldX,
          offsetY: worldPt.y - active.startWorldY,
          dropTarget,
        };
        setCursorStyle('grabbing');
        setDragTick((t) => t + 1);
        return;
      }
      return;
    }

    // Hover tracking (decoupled from selection!)
    const worldPt = screenToWorld(sx, sy, camera);
    const hit = hitTest(worldPt, layout, camera.zoom);
    if (!hit) {
      if (state.hover.kind !== null) dispatch({ type: 'SET_HOVER', hover: { kind: null } });
      setCursorStyle(spacePressedRef.current ? 'grab' : 'default');
      return;
    }

    if (hit.kind === 'collapse-btn' || hit.kind === 'bus-toggle' || hit.kind === 'param-pill') {
      setCursorStyle('pointer');
      dispatch({ type: 'SET_HOVER', hover: { kind: hit.kind, modulePath: hit.node.path } });
    } else if (hit.kind === 'terminal') {
      setCursorStyle('pointer');
      dispatch({
        type: 'SET_HOVER',
        hover: { kind: 'terminal', netPath: hit.terminal.netPath, modulePath: hit.terminal.modulePath },
      });
    } else if (hit.kind === 'wire') {
      setCursorStyle('pointer');
      dispatch({ type: 'SET_HOVER', hover: { kind: 'wire', netPath: hit.wire.netPath } });
    } else if (hit.kind === 'port') {
      setCursorStyle('pointer');
      dispatch({ type: 'SET_HOVER', hover: { kind: 'port', modulePath: hit.node.path, pinId: hit.pin.id } });
    } else {
      setCursorStyle(hit.node.parentPath ? 'grab' : 'default');
      dispatch({ type: 'SET_HOVER', hover: { kind: 'module', modulePath: hit.node.path } });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const active = interactionRef.current;
    interactionRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (active?.mode === 'pan' && !active.didMove && e.button === 0) {
      dispatch({ type: 'CLEAR_SELECTION' });
    }

    if (active?.mode === 'drag-modules' && active.didMove && active.containerPath && active.dropTarget) {
      const containerGuides = layout.columnGuides.filter(
        (g) => g.containerPath === active.containerPath
      );
      const currentColumns = containerGuides.map((g) => ({
        colIndex: g.colIndex,
        orderedModulePaths: g.slots
          .filter((s) => s.modulePath !== undefined)
          .map((s) => s.modulePath!),
      }));

      dispatch({
        type: 'MOVE_MODULES',
        containerPath: active.containerPath,
        movingPaths: active.movingPaths,
        targetCol: active.dropTarget.targetCol,
        targetOrder: active.dropTarget.targetOrder,
        currentColumns,
      });
    }

    dragRenderRef.current = null;
    setDragTick((t) => t + 1);
    setCursorStyle(spacePressedRef.current ? 'grab' : 'default');
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { sx, sy } = getLocalCoords(e.clientX, e.clientY);
    const worldPt = screenToWorld(sx, sy, camera);
    const hit = hitTest(worldPt, layout, camera.zoom);
    if (hit?.kind === 'module' && hit.node.hasChildren) {
      dispatch({ type: 'TOGGLE_COLLAPSE', path: hit.node.path });
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const { sx, sy } = getLocalCoords(e.clientX, e.clientY);
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    setCamera((prev) => zoomAtPoint(prev, sx, sy, factor));
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const { sx, sy } = getLocalCoords(e.clientX, e.clientY);
    const worldPt = screenToWorld(sx, sy, camera);
    const hit = hitTest(worldPt, layout, camera.zoom);

    if (!hit) {
      dispatch({ type: 'CLOSE_CONTEXT_MENU' });
      return;
    }

    const additive = e.ctrlKey || e.metaKey;
    if (hit.kind === 'wire') {
      if (!state.selection.nets.includes(hit.wire.netPath)) {
        dispatch({ type: 'SELECT_NET', path: hit.wire.netPath, additive });
      }
    } else if (hit.kind === 'terminal') {
      if (!state.selection.nets.includes(hit.terminal.netPath)) {
        dispatch({ type: 'SELECT_NET', path: hit.terminal.netPath, additive });
      }
    } else if (hit.kind === 'module' || hit.kind === 'param-pill' || hit.kind === 'collapse-btn') {
      if (!state.selection.modules.includes(hit.node.path)) {
        dispatch({ type: 'SELECT_MODULE', path: hit.node.path, additive });
      }
    }

    dispatch({ type: 'OPEN_CONTEXT_MENU', x: e.clientX, y: e.clientY });
  };

  return (
    <div ref={containerRef} className="canvas-viewport">
      <canvas
        ref={canvasRef}
        style={{ cursor: cursorStyle, display: 'block', width: '100%', height: '100%' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        onWheel={handleWheel}
        onContextMenu={handleContextMenu}
      />

      {/* Minimal HUD telemetry badge */}
      <div className="canvas-hud">
        <span>{Math.round(camera.zoom * 100)}%</span>
        <span className="hud-sep">·</span>
        <span>{layout.nodes.length} {t('hud.nodes')}</span>
        <span className="hud-sep">·</span>
        <span>{layout.wires.length} {t('hud.wires')}</span>
        <span className="hud-sep">·</span>
        <span>{layout.terminals.length} {t('hud.terms')}</span>
        {layout.virtualGroups.length > 0 && (
          <>
            <span className="hud-sep">·</span>
            <span>{layout.virtualGroups.length} {t('hud.groups')}</span>
          </>
        )}
        {state.highlight.label && (
          <>
            <span className="hud-sep">·</span>
            <button
              className="hud-highlight-pill"
              onClick={() => dispatch({ type: 'CLEAR_HIGHLIGHT' })}
              title={t('hud.highlightClearTitle')}
            >
              {t('hud.highlightPrefix', { label: state.highlight.label })}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
