import type {
  LayoutResult,
  NodeLayout,
  PinLayout,
  Rect,
  RoutedWire,
  TerminalBadge,
  VirtualGroupLayout,
} from '../layout/types';
import type { HighlightState, HoverState, ThemeMode } from '../state/store';
import type { SelectionState } from '../state/contextMenuActions';
import type { Camera } from './camera';
import type { DropTarget } from './hitTest';

export interface RenderContextData {
  layout: LayoutResult;
  camera: Camera;
  width: number;
  height: number;
  theme: ThemeMode;
  selection: SelectionState;
  highlight: HighlightState;
  hover: HoverState;
  customColors: Record<string, string>;
  dragState: {
    movingPaths: Set<string>;
    offsetX: number;
    offsetY: number;
    dropTarget: DropTarget | null;
  } | null;
  marqueeRect: Rect | null;
}

interface Palette {
  bg: string;
  dotGrid: string;
  containerFills: string[];
  containerBorder: string;
  leafFill: string;
  leafBorder: string;
  titleText: string;
  subText: string;
  pinLabel: string;
  pinInput: string;
  pinOutput: string;
  pinParam: string;
  pinInout: string;
  pinBus: string;
  wireDefault: string;
  wireBus: string;
  wireFeedback: string;
  wireParam: string;
  wireClk: string;
  selectionStroke: string;
  highlightStroke: string;
  terminalBg: string;
  terminalBorder: string;
  terminalText: string;
  terminalClkBg: string;
  terminalClkBorder: string;
  pillBg: string;
  pillText: string;
  pillOverrideBg: string;
  pillOverrideText: string;
  collapseBtnBg: string;
  collapseBtnHover: string;
  guideFill: string;
  guideStroke: string;
  marqueeFill: string;
  marqueeStroke: string;
}

// Modern EDA Graphite Dark (flat, crisp engineering contrast — zero neon/glow)
const DARK_PALETTE: Palette = {
  bg: '#111316',
  dotGrid: 'rgba(160, 170, 184, 0.14)',
  containerFills: ['#16191e', '#1a1e24', '#1e222a'],
  containerBorder: '#343b46',
  leafFill: '#1d2128',
  leafBorder: '#434c5b',
  titleText: '#e8ecf2',
  subText: '#8c96a6',
  pinLabel: '#c3cbd6',
  pinInput: '#4da6e8',
  pinOutput: '#45b884',
  pinParam: '#d99b26',
  pinInout: '#b084d9',
  pinBus: '#5fa0e8',
  wireDefault: '#5b6677',
  wireBus: '#4d8cd9',
  wireFeedback: '#d98a26',
  wireParam: '#9f7fd1',
  wireClk: '#3da89c',
  selectionStroke: '#4da6e8',
  highlightStroke: '#e6a22e',
  terminalBg: '#1b2633',
  terminalBorder: '#4da6e8',
  terminalText: '#dce7f3',
  terminalClkBg: '#172928',
  terminalClkBorder: '#3da89c',
  pillBg: '#232830',
  pillText: '#cbd2dc',
  pillOverrideBg: '#332711',
  pillOverrideText: '#f0b84d',
  collapseBtnBg: '#252a33',
  collapseBtnHover: '#323945',
  guideFill: 'rgba(77, 166, 232, 0.08)',
  guideStroke: '#4da6e8',
  marqueeFill: 'rgba(77, 166, 232, 0.10)',
  marqueeStroke: '#4da6e8',
};

// VS Code Neutral Gray (classic editor dark-gray palette — zero neon/glow)
const VSCODE_PALETTE: Palette = {
  bg: '#1e1e1e',
  dotGrid: 'rgba(150, 150, 150, 0.14)',
  containerFills: ['#252526', '#2a2a2d', '#2f2f33'],
  containerBorder: '#3e3e42',
  leafFill: '#2d2d30',
  leafBorder: '#4e4e52',
  titleText: '#d4d4d4',
  subText: '#969696',
  pinLabel: '#cccccc',
  pinInput: '#3794ff',
  pinOutput: '#4ec9b0',
  pinParam: '#cca700',
  pinInout: '#c586c0',
  pinBus: '#4fc1ff',
  wireDefault: '#6e7681',
  wireBus: '#3794ff',
  wireFeedback: '#d7ba7d',
  wireParam: '#c586c0',
  wireClk: '#4ec9b0',
  selectionStroke: '#3794ff',
  highlightStroke: '#cca700',
  terminalBg: '#1d3650',
  terminalBorder: '#3794ff',
  terminalText: '#d4d4d4',
  terminalClkBg: '#1e3531',
  terminalClkBorder: '#4ec9b0',
  pillBg: '#323233',
  pillText: '#cccccc',
  pillOverrideBg: '#3b3216',
  pillOverrideText: '#dcdcaa',
  collapseBtnBg: '#323233',
  collapseBtnHover: '#3e3e42',
  guideFill: 'rgba(55, 148, 255, 0.08)',
  guideStroke: '#3794ff',
  marqueeFill: 'rgba(55, 148, 255, 0.10)',
  marqueeStroke: '#3794ff',
};

// Swiss Engineering Drafting Paper Light (KiCad / technical schematic aesthetic)
const LIGHT_PALETTE: Palette = {
  bg: '#f2f3f5',
  dotGrid: 'rgba(70, 78, 92, 0.18)',
  containerFills: ['#ffffff', '#f6f7f9', '#eceef2'],
  containerBorder: '#a0a8b4',
  leafFill: '#ffffff',
  leafBorder: '#6e7785',
  titleText: '#14171c',
  subText: '#515a68',
  pinLabel: '#2c333d',
  pinInput: '#0b6fb8',
  pinOutput: '#0f7d50',
  pinParam: '#a16207',
  pinInout: '#6d3fb3',
  pinBus: '#1d5eb5',
  wireDefault: '#5a6370',
  wireBus: '#1d5eb5',
  wireFeedback: '#b8620c',
  wireParam: '#6d3fb3',
  wireClk: '#0d766e',
  selectionStroke: '#0b6fb8',
  highlightStroke: '#c95c0c',
  terminalBg: '#e8f1f9',
  terminalBorder: '#0b6fb8',
  terminalText: '#0f3959',
  terminalClkBg: '#e4f2f0',
  terminalClkBorder: '#0d766e',
  pillBg: '#e8eaee',
  pillText: '#2c333d',
  pillOverrideBg: '#fdf2d6',
  pillOverrideText: '#854d0e',
  collapseBtnBg: '#e8eaee',
  collapseBtnHover: '#d5d9e0',
  guideFill: 'rgba(11, 111, 184, 0.08)',
  guideStroke: '#0b6fb8',
  marqueeFill: 'rgba(11, 111, 184, 0.08)',
  marqueeStroke: '#0b6fb8',
};

function crispRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 2): void {
  const rr = Math.min(r, 2, w / 2, h / 2);
  ctx.beginPath();
  if (rr <= 0) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawDraftingGrid(ctx: CanvasRenderingContext2D, cam: Camera, width: number, height: number, color: string): void {
  const step = 32;
  const screenStep = step * cam.zoom;
  if (screenStep < 12) return;
  const startX = Math.floor(-cam.panX / screenStep) * screenStep + (cam.panX % screenStep);
  const startY = Math.floor(-cam.panY / screenStep) * screenStep + (cam.panY % screenStep);
  ctx.fillStyle = color;
  for (let x = startX; x < width; x += screenStep) {
    for (let y = startY; y < height; y += screenStep) {
      ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
    }
  }
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  fromX: number,
  fromY: number,
  size: number,
  color: string
): void {
  const angle = Math.atan2(y - fromY, x - fromX);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-size, -size * 0.5);
  ctx.lineTo(-size, size * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPin(
  ctx: CanvasRenderingContext2D,
  pin: PinLayout,
  pal: Palette,
  zoom: number,
  isNodeDimmed: boolean
): void {
  const sideColor = pin.isBus
    ? pal.pinBus
    : pin.side === 'input'
    ? pal.pinInput
    : pin.side === 'output'
    ? pal.pinOutput
    : pin.side === 'param'
    ? pal.pinParam
    : pal.pinInout;

  ctx.save();
  if (isNodeDimmed) ctx.globalAlpha = 0.22;

  if (pin.isCompressedArrow) {
    ctx.fillStyle = sideColor;
    ctx.beginPath();
    const { x, y } = pin.anchor;
    if (pin.side === 'input') {
      ctx.moveTo(x - 9, y - 4);
      ctx.lineTo(x + 2, y);
      ctx.lineTo(x - 9, y + 4);
    } else if (pin.side === 'output') {
      ctx.moveTo(x - 2, y - 4);
      ctx.lineTo(x + 9, y);
      ctx.lineTo(x - 2, y + 4);
    } else if (pin.side === 'param') {
      ctx.moveTo(x - 4, y - 8);
      ctx.lineTo(x + 4, y - 8);
      ctx.lineTo(x, y + 2);
    } else {
      ctx.moveTo(x - 4, y + 8);
      ctx.lineTo(x + 4, y + 8);
      ctx.lineTo(x, y - 2);
    }
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = sideColor;
    // Flat square schematic pins for EDA look
    const sz = pin.isBus ? 7 : 5;
    ctx.fillRect(pin.anchor.x - sz / 2, pin.anchor.y - sz / 2, sz, sz);
  }

  if (zoom >= 0.34) {
    ctx.font =
      pin.depth > 0
        ? '500 9.5px "Inter", "Segoe UI", sans-serif'
        : '500 10px "Inter", "Segoe UI", sans-serif';
    ctx.fillStyle = pin.isBus ? pal.pinBus : pal.pinLabel;
    ctx.textBaseline = 'middle';

    if (pin.side === 'input') {
      const indent = pin.depth * 10;
      const chevronOffset = pin.isBus ? 24 : 9;
      if (pin.busToggleRect) {
        const b = pin.busToggleRect;
        crispRect(ctx, b.x, b.y, b.width, b.height, 1);
        ctx.fillStyle = pal.pillBg;
        ctx.fill();
        ctx.strokeStyle = pal.pinBus;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = pal.pinBus;
        ctx.font = '700 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(pin.isBusExpanded ? '−' : '+', b.x + b.width / 2, b.y + b.height / 2 + 0.5);
        ctx.font =
          pin.depth > 0
            ? '500 9.5px "Inter", "Segoe UI", sans-serif'
            : '500 10px "Inter", "Segoe UI", sans-serif';
        ctx.fillStyle = pal.pinBus;
      }
      ctx.textAlign = 'left';
      ctx.fillText(pin.label, pin.anchor.x + indent + chevronOffset, pin.anchor.y);
    } else if (pin.side === 'output') {
      const indent = pin.depth * 10;
      const chevronOffset = pin.isBus ? 24 : 9;
      if (pin.busToggleRect) {
        const b = pin.busToggleRect;
        crispRect(ctx, b.x, b.y, b.width, b.height, 1);
        ctx.fillStyle = pal.pillBg;
        ctx.fill();
        ctx.strokeStyle = pal.pinBus;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = pal.pinBus;
        ctx.font = '700 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(pin.isBusExpanded ? '−' : '+', b.x + b.width / 2, b.y + b.height / 2 + 0.5);
        ctx.font =
          pin.depth > 0
            ? '500 9.5px "Inter", "Segoe UI", sans-serif'
            : '500 10px "Inter", "Segoe UI", sans-serif';
        ctx.fillStyle = pal.pinBus;
      }
      ctx.textAlign = 'right';
      ctx.fillText(pin.label, pin.anchor.x - indent - chevronOffset, pin.anchor.y);
    } else if (pin.side === 'param') {
      ctx.textAlign = 'center';
      ctx.fillStyle = pal.pinParam;
      ctx.fillText(pin.label, pin.anchor.x, pin.anchor.y + 10);
    } else {
      ctx.textAlign = 'center';
      ctx.fillStyle = pal.pinInout;
      ctx.fillText(pin.label, pin.anchor.x, pin.anchor.y - 10);
    }
  }

  ctx.restore();
}

function drawNode(
  ctx: CanvasRenderingContext2D,
  node: NodeLayout,
  pal: Palette,
  zoom: number,
  isSelected: boolean,
  isHighlighted: boolean,
  isHovered: boolean,
  isDimmed: boolean,
  isCollapseBtnHovered: boolean,
  customColor: string | undefined,
  dragOffset: { x: number; y: number } | null
): void {
  const x = node.rect.x + (dragOffset?.x ?? 0);
  const y = node.rect.y + (dragOffset?.y ?? 0);
  const { width: w, height: h } = node.rect;
  const isContainer = node.hasChildren && !node.isCollapsed;

  ctx.save();
  if (isDimmed && !isSelected && !isHighlighted) {
    ctx.globalAlpha = 0.22;
  }
  if (dragOffset) {
    ctx.globalAlpha = 0.85;
  }

  crispRect(ctx, x, y, w, h, 2);
  ctx.fillStyle = isContainer
    ? pal.containerFills[node.depth % pal.containerFills.length]
    : pal.leafFill;
  ctx.fill();

  // Sharp solid border (dashed for vendor primitive / blackbox nodes) — NO shadowBlur glow
  if (node.isBlackbox && !isSelected && !isHighlighted) {
    ctx.setLineDash([4, 3]);
  }
  ctx.lineWidth = isSelected ? 2 : isHighlighted ? 2.2 : isHovered ? 1.5 : 1;
  ctx.strokeStyle = isSelected
    ? pal.selectionStroke
    : isHighlighted
    ? pal.highlightStroke
    : customColor
    ? customColor
    : node.isBlackbox
    ? pal.pinParam
    : isContainer
    ? pal.containerBorder
    : pal.leafBorder;
  ctx.stroke();
  ctx.setLineDash([]);

  // Flat 3px top accent rule for custom color
  if (customColor) {
    ctx.fillStyle = customColor;
    ctx.fillRect(x + 1, y + 1, w - 2, 3);
  }

  // Outer engineering dashed frame for selection
  if (isSelected) {
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = pal.selectionStroke;
    ctx.strokeRect(x - 3.5, y - 3.5, w + 7, h + 7);
    ctx.restore();
  }

  // Header band rule for expanded containers
  if (isContainer) {
    ctx.fillStyle = pal.titleText;
    ctx.font = '600 12.5px "Inter", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(node.wrappedTitle.join(' '), x + w / 2, y + 19);

    if (zoom >= 0.25) {
      ctx.fillStyle = pal.subText;
      ctx.font = '500 9.5px "JetBrains Mono", "Consolas", monospace';
      ctx.fillText(node.moduleName, x + w / 2, y + 34);
    }

    ctx.strokeStyle = pal.containerBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y + 44);
    ctx.lineTo(x + w, y + 44);
    ctx.stroke();
  } else {
    const lineHeight = 14.5;
    const totalTitleH = node.wrappedTitle.length * lineHeight;
    const centerY = y + h / 2 - (zoom >= 0.28 ? 6 : 0);
    const firstLineY = centerY - totalTitleH / 2 + lineHeight / 2;

    ctx.fillStyle = pal.titleText;
    ctx.font =
      zoom < 0.28
        ? '600 11px "Inter", "Segoe UI", sans-serif'
        : '600 12px "Inter", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    node.wrappedTitle.forEach((line, idx) => {
      ctx.fillText(line, x + w / 2, firstLineY + idx * lineHeight);
    });

    if (zoom >= 0.28) {
      ctx.fillStyle = node.isBlackbox ? pal.pinParam : pal.subText;
      ctx.font = '500 9.5px "JetBrains Mono", "Consolas", monospace';
      ctx.fillText(
        node.isBlackbox
          ? `[PRIM] ${node.moduleName}`
          : node.isCollapsed
          ? `${node.moduleName} [collapsed]`
          : node.moduleName,
        x + w / 2,
        firstLineY + node.wrappedTitle.length * lineHeight + 2
      );
    }
  }

  // Collapse toggle square in top-right corner
  if (node.collapseBtnRect) {
    const b = {
      x: node.collapseBtnRect.x + (dragOffset?.x ?? 0),
      y: node.collapseBtnRect.y + (dragOffset?.y ?? 0),
      width: node.collapseBtnRect.width,
      height: node.collapseBtnRect.height,
    };
    crispRect(ctx, b.x, b.y, b.width, b.height, 1);
    ctx.fillStyle = isCollapseBtnHovered ? pal.collapseBtnHover : pal.collapseBtnBg;
    ctx.fill();
    ctx.strokeStyle = pal.containerBorder;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = pal.titleText;
    ctx.font = '700 12px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(node.isCollapsed ? '+' : '−', b.x + b.width / 2, b.y + b.height / 2 + 0.5);
  }

  // Compact top parameter badge
  if (node.paramPillRect && zoom >= 0.35) {
    const pr = {
      x: node.paramPillRect.x + (dragOffset?.x ?? 0),
      y: node.paramPillRect.y + (dragOffset?.y ?? 0),
      width: node.paramPillRect.width,
      height: node.paramPillRect.height,
    };
    const hasOverride = node.overriddenParamCount > 0;
    crispRect(ctx, pr.x, pr.y, pr.width, pr.height, 2);
    ctx.fillStyle = hasOverride ? pal.pillOverrideBg : pal.pillBg;
    ctx.fill();
    ctx.strokeStyle = hasOverride ? pal.pinParam : pal.containerBorder;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = hasOverride ? pal.pillOverrideText : pal.pillText;
    ctx.font = '600 9.5px "JetBrains Mono", "Consolas", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      hasOverride ? `P:${node.paramCount}*` : `P:${node.paramCount}`,
      pr.x + pr.width / 2,
      pr.y + pr.height / 2 + 0.5
    );
  }

  ctx.restore();

  if (!dragOffset) {
    for (const pin of node.pins) {
      drawPin(ctx, pin, pal, zoom, isDimmed && !isSelected && !isHighlighted);
    }
  }
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(167, 139, 250, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return `rgba(167, 139, 250, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawVirtualGroup(
  ctx: CanvasRenderingContext2D,
  vg: VirtualGroupLayout,
  pal: Palette,
  zoom: number
): void {
  const { x, y, width: w, height: h } = vg.rect;
  ctx.save();
  crispRect(ctx, x, y, w, h, 2);
  ctx.fillStyle = hexToRgba(vg.color, 0.06);
  ctx.fill();
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = vg.color;
  ctx.stroke();
  ctx.setLineDash([]);

  if (zoom >= 0.18) {
    const label = `[G] ${vg.name} (${vg.memberPaths.length})`;
    ctx.font = '600 10px "JetBrains Mono", "Consolas", monospace';
    const tw = ctx.measureText(label).width + 12;
    const pillH = 16;
    const px = x + 6;
    const py = y - pillH / 2;
    crispRect(ctx, px, py, tw, pillH, 2);
    ctx.fillStyle = pal.pillBg;
    ctx.fill();
    ctx.strokeStyle = vg.color;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = vg.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px + 6, py + pillH / 2 + 0.5);
  }
  ctx.restore();
}

function drawWire(
  ctx: CanvasRenderingContext2D,
  wire: RoutedWire,
  pal: Palette,
  isSelected: boolean,
  isHighlighted: boolean,
  isHovered: boolean,
  isDimmed: boolean,
  customColor: string | undefined
): void {
  if (wire.points.length < 2) return;

  const active = isSelected || isHighlighted || isHovered;
  const isBundledCustomBus = Boolean(wire.customBusMemberCount && wire.customBusMemberCount > 0);
  const baseColor = customColor
    ? customColor
    : wire.customBusColor
    ? wire.customBusColor
    : wire.isClockOrReset
    ? pal.wireClk
    : wire.kind === 'param'
    ? pal.wireParam
    : wire.isFeedback
    ? pal.wireFeedback
    : wire.isBus
    ? pal.wireBus
    : pal.wireDefault;

  ctx.save();
  if (isDimmed && !active) {
    ctx.globalAlpha = 0.14;
  }

  const lineW = active
    ? isBundledCustomBus
      ? 4.6
      : wire.isBus
      ? 3.4
      : 2.4
    : isBundledCustomBus
    ? 3.6
    : wire.isBus
    ? 2.4
    : wire.bitWidth > 1
    ? 1.7
    : 1.2;

  ctx.strokeStyle = isSelected ? pal.selectionStroke : isHighlighted ? pal.highlightStroke : baseColor;
  ctx.lineWidth = lineW;
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'butt';

  if (wire.kind === 'param') {
    ctx.setLineDash([4, 3]);
  } else if (wire.isFeedback) {
    ctx.setLineDash([6, 3]);
  }

  ctx.beginPath();
  ctx.moveTo(wire.points[0].x, wire.points[0].y);
  for (let i = 1; i < wire.points.length; i++) {
    ctx.lineTo(wire.points[i].x, wire.points[i].y);
  }
  ctx.stroke();

  if (isBundledCustomBus) {
    ctx.strokeStyle = pal.bg;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.setLineDash([]);

  const last = wire.points[wire.points.length - 1];
  const prev = wire.points[wire.points.length - 2];
  drawArrowHead(
    ctx,
    last.x,
    last.y,
    prev.x,
    prev.y,
    active || isBundledCustomBus ? 8 : 5.5,
    isSelected ? pal.selectionStroke : isHighlighted ? pal.highlightStroke : baseColor
  );

  if (active || isBundledCustomBus) {
    const labelText = isBundledCustomBus
      ? wire.name
      : wire.bitWidth > 1
      ? `${wire.name} [${wire.bitWidth}]`
      : wire.name;
    ctx.font = '600 9.5px "JetBrains Mono", "Consolas", monospace';
    const tw = ctx.measureText(labelText).width + 8;
    crispRect(ctx, wire.labelPos.x - tw / 2, wire.labelPos.y - 7.5, tw, 15, 2);
    ctx.fillStyle = pal.pillBg;
    ctx.fill();
    ctx.strokeStyle = isHighlighted ? pal.highlightStroke : isSelected ? pal.selectionStroke : baseColor;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = pal.titleText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, wire.labelPos.x, wire.labelPos.y);
  }

  ctx.restore();
}

function drawTerminal(
  ctx: CanvasRenderingContext2D,
  term: TerminalBadge,
  pal: Palette,
  zoom: number,
  isSelected: boolean,
  isHighlighted: boolean,
  isHoveredNet: boolean,
  isDimmed: boolean,
  customColor: string | undefined
): void {
  if (zoom < 0.25 && !isHighlighted && !isHoveredNet && !isSelected) return;

  const active = isSelected || isHighlighted || isHoveredNet;
  ctx.save();
  if (isDimmed && !active) {
    ctx.globalAlpha = 0.22;
  }

  const accent = isSelected
    ? pal.selectionStroke
    : active
    ? pal.highlightStroke
    : customColor ?? (term.isClockOrReset ? pal.terminalClkBorder : pal.terminalBorder);

  ctx.strokeStyle = accent;
  ctx.lineWidth = active ? 2 : 1.1;
  ctx.beginPath();
  ctx.moveTo(term.anchor.x, term.anchor.y);
  if (term.side === 'input') ctx.lineTo(term.rect.x + term.rect.width, term.anchor.y);
  else if (term.side === 'output') ctx.lineTo(term.rect.x, term.anchor.y);
  else if (term.side === 'param') ctx.lineTo(term.anchor.x, term.rect.y + term.rect.height);
  else ctx.lineTo(term.anchor.x, term.rect.y);
  ctx.stroke();

  crispRect(ctx, term.rect.x, term.rect.y, term.rect.width, term.rect.height, 2);
  ctx.fillStyle = active
    ? isSelected
      ? pal.selectionStroke
      : pal.highlightStroke
    : term.isClockOrReset
    ? pal.terminalClkBg
    : pal.terminalBg;
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.lineWidth = active ? 1.5 : 1;
  ctx.stroke();

  ctx.fillStyle = active ? '#111316' : pal.terminalText;
  ctx.font = '600 9.5px "JetBrains Mono", "Consolas", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(term.label, term.rect.x + term.rect.width / 2, term.rect.y + term.rect.height / 2 + 0.5);

  ctx.restore();
}

export function renderCanvas(ctx: CanvasRenderingContext2D, data: RenderContextData): void {
  const {
    layout,
    camera,
    width,
    height,
    theme,
    selection,
    highlight,
    hover,
    customColors,
    dragState,
    marqueeRect,
  } = data;
  const pal = theme === 'dark' ? DARK_PALETTE : theme === 'vscode' ? VSCODE_PALETTE : LIGHT_PALETTE;

  ctx.save();
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, width, height);
  drawDraftingGrid(ctx, camera, width, height, pal.dotGrid);

  ctx.translate(camera.panX, camera.panY);
  ctx.scale(camera.zoom, camera.zoom);

  const selectedModSet = new Set(selection.modules);
  const selectedNetSet = new Set(selection.nets);
  const hasHighlight = highlight.modules.size > 0 || highlight.nets.size > 0;
  const hoveredNetPath =
    hover.kind === 'wire' || hover.kind === 'terminal' ? hover.netPath : undefined;

  const nodesShallowFirst = [...layout.nodes].sort((a, b) => a.depth - b.depth);
  for (const node of nodesShallowFirst) {
    if (!(node.hasChildren && !node.isCollapsed)) continue;
    drawNode(
      ctx,
      node,
      pal,
      camera.zoom,
      selectedModSet.has(node.path),
      highlight.modules.has(node.path),
      hover.kind === 'module' && hover.modulePath === node.path,
      hasHighlight && !highlight.modules.has(node.path),
      hover.kind === 'collapse-btn' && hover.modulePath === node.path,
      customColors[node.path],
      null
    );
  }

  for (const vg of layout.virtualGroups) {
    drawVirtualGroup(ctx, vg, pal, camera.zoom);
  }

  if (dragState?.dropTarget) {
    const dt = dragState.dropTarget;
    ctx.save();
    crispRect(ctx, dt.guideRect.x, dt.guideRect.y, dt.guideRect.width, dt.guideRect.height, 2);
    ctx.fillStyle = pal.guideFill;
    ctx.fill();
    ctx.setLineDash([5, 3]);
    ctx.strokeStyle = pal.guideStroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = pal.selectionStroke;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(dt.guideRect.x + 6, dt.insertY);
    ctx.lineTo(dt.guideRect.x + dt.guideRect.width - 6, dt.insertY);
    ctx.stroke();
    ctx.restore();
  }

  for (const node of nodesShallowFirst) {
    if (node.hasChildren && !node.isCollapsed) continue;
    const isMoving = Boolean(dragState?.movingPaths.has(node.path));
    drawNode(
      ctx,
      node,
      pal,
      camera.zoom,
      selectedModSet.has(node.path),
      highlight.modules.has(node.path),
      hover.kind === 'module' && hover.modulePath === node.path,
      hasHighlight && !highlight.modules.has(node.path),
      hover.kind === 'collapse-btn' && hover.modulePath === node.path,
      customColors[node.path],
      isMoving && dragState ? { x: dragState.offsetX, y: dragState.offsetY } : null
    );
  }

  const isWireInSet = (w: RoutedWire, set: Set<string>): boolean => {
    if (set.has(w.netPath)) return true;
    if (w.parentNetPath && set.has(w.parentNetPath)) return true;
    if (w.customBusMemberPaths?.some((mp) => set.has(mp))) return true;
    return false;
  };
  const passiveWires: RoutedWire[] = [];
  const activeWires: RoutedWire[] = [];
  for (const w of layout.wires) {
    const isSel = isWireInSet(w, selectedNetSet);
    const isHl = isWireInSet(w, highlight.nets);
    const isHov =
      hoveredNetPath !== undefined &&
      (w.netPath === hoveredNetPath ||
        w.parentNetPath === hoveredNetPath ||
        Boolean(w.customBusMemberPaths?.includes(hoveredNetPath)));
    if (isSel || isHl || isHov) activeWires.push(w);
    else passiveWires.push(w);
  }

  for (const w of passiveWires) {
    drawWire(ctx, w, pal, false, false, false, hasHighlight || Boolean(hoveredNetPath), customColors[w.netPath]);
  }
  for (const w of activeWires) {
    const isSel = isWireInSet(w, selectedNetSet);
    const isHl = isWireInSet(w, highlight.nets);
    const isHov =
      hoveredNetPath !== undefined &&
      (w.netPath === hoveredNetPath ||
        w.parentNetPath === hoveredNetPath ||
        Boolean(w.customBusMemberPaths?.includes(hoveredNetPath)));
    drawWire(ctx, w, pal, isSel, isHl, isHov, false, customColors[w.netPath]);
  }

  for (const term of layout.terminals) {
    const isSel = selectedNetSet.has(term.netPath);
    const isHl = highlight.nets.has(term.netPath);
    const isHovNet = hoveredNetPath === term.netPath;
    drawTerminal(
      ctx,
      term,
      pal,
      camera.zoom,
      isSel,
      isHl,
      isHovNet,
      hasHighlight && !isHl && !isHovNet,
      customColors[term.netPath]
    );
  }

  // Marquee box-select rectangle (crisp 1px dashed engineering selection box)
  if (marqueeRect && marqueeRect.width > 1 && marqueeRect.height > 1) {
    ctx.save();
    ctx.fillStyle = pal.marqueeFill;
    ctx.fillRect(marqueeRect.x, marqueeRect.y, marqueeRect.width, marqueeRect.height);
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = pal.marqueeStroke;
    ctx.lineWidth = 1.2 / Math.max(0.25, camera.zoom);
    ctx.strokeRect(marqueeRect.x, marqueeRect.y, marqueeRect.width, marqueeRect.height);
    ctx.restore();
  }

  ctx.restore();
}
