import type { Point, Rect } from '../layout/types';

export interface Camera {
  /** World X translated to screen origin (screen = (world + x) * zoom or screen = world * zoom + panX). */
  panX: number;
  panY: number;
  zoom: number;
}

export const MIN_ZOOM = 0.08;
export const MAX_ZOOM = 4.0;

export function screenToWorld(screenX: number, screenY: number, cam: Camera): Point {
  return {
    x: (screenX - cam.panX) / cam.zoom,
    y: (screenY - cam.panY) / cam.zoom,
  };
}

export function worldToScreen(worldX: number, worldY: number, cam: Camera): Point {
  return {
    x: worldX * cam.zoom + cam.panX,
    y: worldY * cam.zoom + cam.panY,
  };
}

export function zoomAtPoint(
  cam: Camera,
  screenX: number,
  screenY: number,
  factor: number
): Camera {
  const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, cam.zoom * factor));
  const worldBefore = screenToWorld(screenX, screenY, cam);
  return {
    zoom: nextZoom,
    panX: screenX - worldBefore.x * nextZoom,
    panY: screenY - worldBefore.y * nextZoom,
  };
}

export function computeFitCamera(
  bounds: Rect,
  viewportW: number,
  viewportH: number,
  padding = 42
): Camera {
  const safeW = Math.max(100, viewportW - padding * 2);
  const safeH = Math.max(100, viewportH - padding * 2);
  const zx = safeW / Math.max(1, bounds.width);
  const zy = safeH / Math.max(1, bounds.height);
  const zoom = Math.max(MIN_ZOOM, Math.min(1.35, Math.min(zx, zy)));
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  return {
    zoom,
    panX: viewportW / 2 - cx * zoom,
    panY: viewportH / 2 - cy * zoom,
  };
}

export function computeCenterOnRectCamera(
  rect: Rect,
  viewportW: number,
  viewportH: number,
  currentZoom: number
): Camera {
  const targetZoom = Math.max(
    MIN_ZOOM,
    Math.min(
      1.6,
      Math.max(currentZoom, Math.min((viewportW * 0.6) / rect.width, (viewportH * 0.6) / rect.height))
    )
  );
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  return {
    zoom: targetZoom,
    panX: viewportW / 2 - cx * targetZoom,
    panY: viewportH / 2 - cy * targetZoom,
  };
}
