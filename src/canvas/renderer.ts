import type {
  LayoutResult,
  NodeLayout,
  PinLayout,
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
  highlightGlow: string;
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
}

const DARK_PALETTE: Palette = {
  bg: '#0c1118',
  dotGrid: 'rgba(148, 163, 184, 0.11)',
  containerFills: ['#111824', '#141e2d', '#182436'],
  containerBorder: '#2a3a52',
  leafFill: '#182231',
  leafBorder: '#344761',
  titleText: '#e6edf6',
  subText: '#7c93b0',
  pinLabel: '#b6c5d8',
  pinInput: '#38bdf8',
  pinOutput: '#34d399',
  pinParam: '#fbbf24',
  pinInout: '#c084fc',
  pinBus: '#60a5fa',
  wireDefault: '#4c6584',
  wireBus: '#3b82f6',
  wireFeedback: '#f59e0b',
  wireParam: '#a78bfa',
  wireClk: '#2dd4bf',
  selectionStroke: '#38bdf8',
  highlightGlow: '#facc15',
  terminalBg: '#172334',
  terminalBorder: '#38bdf8',
  terminalText: '#dbeafe',
  terminalClkBg: '#122b2e',
  terminalClkBorder: '#2dd4bf',
  pillBg: '#1e293b',
  pillText: '#cbd5e1',
  pillOverrideBg: '#422006',
  pillOverrideText: '#fbbf24',
  collapseBtnBg: '#223146',
  collapseBtnHover: '#314663',
  guideFill: 'rgba(56, 189, 248, 0.08)',
  guideStroke: 'rgba(56, 189, 248, 0.68)',
};

const LIGHT_PALETTE: Palette = {
  bg: '#f4f7fb',
  dotGrid: 'rgba(71, 85, 105, 0.16)',
  containerFills: ['#eef3f9', '#e6edf6', '#dde7f2'],
  containerBorder: '#9fb2c9',
  leafFill: '#ffffff',
  leafBorder: '#94a8c0',
  titleText: '#0f172a',
  subText: '#475569',
  pinLabel: '#334155',
  pinInput: '#0284c7',
  pinOutput: '#059669',
  pinParam: '#b45309',
  pinInout: '#7c3aed',
  pinBus: '#2563eb',
  wireDefault: '#64748b',
  wireBus: '#2563eb',
  wireFeedback: '#d97706',
  wireParam: '#7c3aed',
  wireClk: '#0d9488',
  selectionStroke: '#0284c7',
  highlightGlow: '#ea580c',
  terminalBg: '#e0f2fe',
  terminalBorder: '#0284c7',
  terminalText: '#0c4a6e',
  terminalClkBg: '#ccfbf1',
  terminalClkBorder: '#0d9488',
  pillBg: '#e2e8f0',
  pillText: '#334155',
  pillOverrideBg: '#fef3c7',
  pillOverrideText: '#92400e',
  collapseBtnBg: '#e2e8f0',
  collapseBtnHover: '#cbd5e1',
  guideFill: 'rgba(2, 132, 199, 0.09)',
  guideStroke: 'rgba(2, 132, 199, 0.72)',
};

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawDotGrid(ctx: CanvasRenderingContext2D, cam: Camera, width: number, height: number, color: string): void {
  const step = 32;
  const screenStep = step * cam.zoom;
  if (screenStep < 10) return;
  const startX = Math.floor(-cam.panX / screenStep) * screenStep + (cam.panX % screenStep);
  const startY = Math.floor(-cam.panY / screenStep) * screenStep + (cam.panY % screenStep);
  ctx.fillStyle = color;
  const r = cam.zoom < 0.5 ? 1 : 1.25;
  for (let x = startX; x < width; x += screenStep) {
    for (let y = startY; y < height; y += screenStep) {
      ctx.fillRect(x - r / 2, y - r / 2, r, r);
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
  ctx.lineTo(-size, -size * 0.55);
  ctx.lineTo(-size, size * 0.55);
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
  const sideColor =
    pin.isBus
      ? pal.pinBus
      : pin.side === 'input'
      ? pal.pinInput
      : pin.side === 'output'
      ? pal.pinOutput
      : pin.side === 'param'
      ? pal.pinParam
      : pal.pinInout;

  ctx.save();
  if (isNodeDimmed) ctx.globalAlpha = 0.25;

  // Draw anchor dot or compressed arrow triangle
  if (pin.isCompressedArrow) {
    ctx.fillStyle = sideColor;
    ctx.beginPath();
    const { x, y } = pin.anchor;
    if (pin.side === 'input') {
      ctx.moveTo(x - 10, y - 5);
      ctx.lineTo(x + 2, y);
      ctx.lineTo(x - 10, y + 5);
    } else if (pin.side === 'output') {
      ctx.moveTo(x - 2, y - 5);
      ctx.lineTo(x + 10, y);
      ctx.lineTo(x - 2, y + 5);
    } else if (pin.side === 'param') {
      ctx.moveTo(x - 5, y - 9);
      ctx.lineTo(x + 5, y - 9);
      ctx.lineTo(x, y + 2);
    } else {
      ctx.moveTo(x - 5, y + 9);
      ctx.lineTo(x + 5, y + 9);
      ctx.lineTo(x, y - 2);
    }
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = sideColor;
    if (pin.isBus) {
      roundRect(ctx, pin.anchor.x - 4, pin.anchor.y - 4, 8, 8, 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(pin.anchor.x, pin.anchor.y, 3.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Labels shown when zoomed sufficiently for crisp legibility
  if (zoom >= 0.34) {
    ctx.font = pin.depth > 0 ? '500 9.5px "Inter", "Segoe UI", sans-serif' : '500 10px "Inter", "Segoe UI", sans-serif';
    ctx.fillStyle = pin.isBus ? pal.pinBus : pal.pinLabel;
    ctx.textBaseline = 'middle';

    if (pin.side === 'input') {
      const indent = pin.depth * 10;
      const chevronOffset = pin.isBus ? 24 : 9;
      if (pin.busToggleRect) {
        const b = pin.busToggleRect;
        roundRect(ctx, b.x, b.y, b.width, b.height, 3);
        ctx.fillStyle = pal.pillBg;
        ctx.fill();
        ctx.strokeStyle = pal.pinBus;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = pal.pinBus;
        ctx.font = '700 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(pin.isBusExpanded ? '−' : '+', b.x + b.width / 2, b.y + b.height / 2 + 0.5);
        ctx.font = pin.depth > 0 ? '500 9.5px "Inter", "Segoe UI", sans-serif' : '500 10px "Inter", "Segoe UI", sans-serif';
        ctx.fillStyle = pal.pinBus;
      }
      ctx.textAlign = 'left';
      ctx.fillText(pin.label, pin.anchor.x + indent + chevronOffset, pin.anchor.y);
    } else if (pin.side === 'output') {
      const indent = pin.depth * 10;
      const chevronOffset = pin.isBus ? 24 : 9;
      if (pin.busToggleRect) {
        const b = pin.busToggleRect;
        roundRect(ctx, b.x, b.y, b.width, b.height, 3);
        ctx.fillStyle = pal.pillBg;
        ctx.fill();
        ctx.strokeStyle = pal.pinBus;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = pal.pinBus;
        ctx.font = '700 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(pin.isBusExpanded ? '−' : '+', b.x + b.width / 2, b.y + b.height / 2 + 0.5);
        ctx.font = pin.depth > 0 ? '500 9.5px "Inter", "Segoe UI", sans-serif' : '500 10px "Inter", "Segoe UI", sans-serif';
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
    ctx.globalAlpha = 0.24;
  }

  if (dragOffset) {
    ctx.globalAlpha = 0.86;
  }

  // Soft outer glow for highlight (strictly decoupled from selection outline!)
  if (isHighlighted) {
    ctx.shadowColor = pal.highlightGlow;
    ctx.shadowBlur = 16;
  }

  roundRect(ctx, x, y, w, h, isContainer ? 12 : 8);
  ctx.fillStyle = isContainer
    ? pal.containerFills[node.depth % pal.containerFills.length]
    : pal.leafFill;
  ctx.fill();
  ctx.shadowBlur = 0;

  // Custom color top accent strip
  if (customColor) {
    ctx.save();
    roundRect(ctx, x, y, w, 5, 4);
    ctx.fillStyle = customColor;
    ctx.fill();
    ctx.restore();
  }

  // Border styling: Selection (solid crisp cyan), Highlight (warm amber), Custom, Default
  ctx.lineWidth = isSelected ? 2.4 : isHighlighted ? 2.2 : isHovered ? 1.6 : 1.15;
  ctx.strokeStyle = isSelected
    ? pal.selectionStroke
    : isHighlighted
    ? pal.highlightGlow
    : customColor
    ? customColor
    : isContainer
    ? pal.containerBorder
    : pal.leafBorder;
  roundRect(ctx, x, y, w, h, isContainer ? 12 : 8);
  ctx.stroke();

  if (isSelected) {
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = pal.selectionStroke;
    roundRect(ctx, x - 4, y - 4, w + 8, h + 8, isContainer ? 15 : 11);
    ctx.stroke();
    ctx.restore();
  }

  // Subtle module header strip for expanded containers
  if (isContainer) {
    ctx.fillStyle = pal.titleText;
    ctx.font = '600 13px "Inter", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const titleStr = node.wrappedTitle.join(' ');
    ctx.fillText(titleStr, x + w / 2, y + 20);

    if (zoom >= 0.25) {
      ctx.fillStyle = pal.subText;
      ctx.font = '500 10px "JetBrains Mono", "Consolas", monospace';
      ctx.fillText(node.moduleName, x + w / 2, y + 36);
    }
  } else {
    // Collapsed or leaf node: title centered vertically and horizontally
    const lineHeight = 15;
    const totalTitleH = node.wrappedTitle.length * lineHeight;
    const centerY = y + h / 2 - (zoom >= 0.28 ? 6 : 0);
    const firstLineY = centerY - totalTitleH / 2 + lineHeight / 2;

    ctx.fillStyle = pal.titleText;
    ctx.font = zoom < 0.28 ? '600 11px "Inter", "Segoe UI", sans-serif' : '600 12px "Inter", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    node.wrappedTitle.forEach((line, idx) => {
      ctx.fillText(line, x + w / 2, firstLineY + idx * lineHeight);
    });

    if (zoom >= 0.28) {
      ctx.fillStyle = pal.subText;
      ctx.font = '500 9.5px "JetBrains Mono", "Consolas", monospace';
      ctx.fillText(
        node.isCollapsed ? `${node.moduleName} (collapsed)` : node.moduleName,
        x + w / 2,
        firstLineY + node.wrappedTitle.length * lineHeight + 2
      );
    }
  }

  // Collapse/expand toggle button in top-right corner
  if (node.collapseBtnRect) {
    const b = {
      x: node.collapseBtnRect.x + (dragOffset?.x ?? 0),
      y: node.collapseBtnRect.y + (dragOffset?.y ?? 0),
      width: node.collapseBtnRect.width,
      height: node.collapseBtnRect.height,
    };
    roundRect(ctx, b.x, b.y, b.width, b.height, 4);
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

  // Compact top parameter pill (when physical param pins are collapsed)
  if (node.paramPillRect && zoom >= 0.35) {
    const pr = {
      x: node.paramPillRect.x + (dragOffset?.x ?? 0),
      y: node.paramPillRect.y + (dragOffset?.y ?? 0),
      width: node.paramPillRect.width,
      height: node.paramPillRect.height,
    };
    const hasOverride = node.overriddenParamCount > 0;
    roundRect(ctx, pr.x, pr.y, pr.width, pr.height, 9);
    ctx.fillStyle = hasOverride ? pal.pillOverrideBg : pal.pillBg;
    ctx.fill();
    ctx.strokeStyle = hasOverride ? pal.pinParam : pal.containerBorder;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = hasOverride ? pal.pillOverrideText : pal.pillText;
    ctx.font = '600 9.5px "JetBrains Mono", "Consolas", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = hasOverride ? `P(${node.paramCount})*` : `P(${node.paramCount})`;
    ctx.fillText(label, pr.x + pr.width / 2, pr.y + pr.height / 2 + 0.5);
  }

  ctx.restore();

  // Render pins in node coordinates (shifted when dragging)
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
  roundRect(ctx, x, y, w, h, 10);
  ctx.fillStyle = hexToRgba(vg.color, 0.08);
  ctx.fill();
  ctx.setLineDash([7, 4]);
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = hexToRgba(vg.color, 0.85);
  ctx.stroke();
  ctx.setLineDash([]);

  if (zoom >= 0.18) {
    const label = `⬡ ${vg.name} (${vg.memberPaths.length})`;
    ctx.font = '600 10.5px "Inter", "Segoe UI", sans-serif';
    const tw = ctx.measureText(label).width + 14;
    const pillH = 18;
    const px = x + 8;
    const py = y - pillH / 2;
    roundRect(ctx, px, py, tw, pillH, 9);
    ctx.fillStyle = pal.pillBg;
    ctx.fill();
    ctx.strokeStyle = vg.color;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = vg.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px + 7, py + pillH / 2 + 0.5);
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
    ctx.globalAlpha = 0.12;
  }

  if (isHighlighted || isHovered) {
    ctx.shadowColor = isHighlighted ? pal.highlightGlow : baseColor;
    ctx.shadowBlur = 10;
  }

  const lineW = active
    ? isBundledCustomBus
      ? 5.0
      : wire.isBus
      ? 3.8
      : 2.8
    : isBundledCustomBus
    ? 4.0
    : wire.isBus
    ? 2.8
    : wire.bitWidth > 1
    ? 1.9
    : 1.3;

  ctx.strokeStyle = isSelected ? pal.selectionStroke : isHighlighted ? pal.highlightGlow : baseColor;
  ctx.lineWidth = lineW;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (wire.kind === 'param') {
    ctx.setLineDash([4, 4]);
  } else if (wire.isFeedback) {
    ctx.setLineDash([6, 4]);
  }

  ctx.beginPath();
  ctx.moveTo(wire.points[0].x, wire.points[0].y);
  for (let i = 1; i < wire.points.length; i++) {
    ctx.lineTo(wire.points[i].x, wire.points[i].y);
  }
  ctx.stroke();

  // Inner pinstripe for bundled Custom Buses so they stand out unmistakably as buses
  if (isBundledCustomBus) {
    ctx.strokeStyle = pal.bg;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  ctx.setLineDash([]);
  ctx.shadowBlur = 0;

  // Directional arrowhead at destination
  const last = wire.points[wire.points.length - 1];
  const prev = wire.points[wire.points.length - 2];
  drawArrowHead(
    ctx,
    last.x,
    last.y,
    prev.x,
    prev.y,
    active || isBundledCustomBus ? 8.5 : 6,
    isSelected ? pal.selectionStroke : isHighlighted ? pal.highlightGlow : baseColor
  );

  // Show label when active OR persistently for collapsed Custom Bus bundles
  if (active || isBundledCustomBus) {
    const labelText = isBundledCustomBus
      ? wire.name
      : wire.bitWidth > 1
      ? `${wire.name} [${wire.bitWidth}]`
      : wire.name;
    ctx.font = '600 10px "JetBrains Mono", "Consolas", monospace';
    const tw = ctx.measureText(labelText).width + 10;
    roundRect(ctx, wire.labelPos.x - tw / 2, wire.labelPos.y - 8, tw, 16, 4);
    ctx.fillStyle = pal.pillBg;
    ctx.fill();
    ctx.strokeStyle = isHighlighted ? pal.highlightGlow : isSelected ? pal.selectionStroke : baseColor;
    ctx.lineWidth = 1.1;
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

  // Short leader stub connecting pin anchor to badge
  ctx.strokeStyle = active
    ? pal.highlightGlow
    : customColor ?? (term.isClockOrReset ? pal.terminalClkBorder : pal.terminalBorder);
  ctx.lineWidth = active ? 2.2 : 1.3;
  ctx.beginPath();
  ctx.moveTo(term.anchor.x, term.anchor.y);
  if (term.side === 'input') ctx.lineTo(term.rect.x + term.rect.width, term.anchor.y);
  else if (term.side === 'output') ctx.lineTo(term.rect.x, term.anchor.y);
  else if (term.side === 'param') ctx.lineTo(term.anchor.x, term.rect.y + term.rect.height);
  else ctx.lineTo(term.anchor.x, term.rect.y);
  ctx.stroke();

  if (active) {
    ctx.shadowColor = isSelected ? pal.selectionStroke : pal.highlightGlow;
    ctx.shadowBlur = 12;
  }

  roundRect(ctx, term.rect.x, term.rect.y, term.rect.width, term.rect.height, 8);
  ctx.fillStyle = active
    ? isSelected
      ? '#0369a1'
      : '#854d0e'
    : term.isClockOrReset
    ? pal.terminalClkBg
    : pal.terminalBg;
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = active
    ? isSelected
      ? pal.selectionStroke
      : pal.highlightGlow
    : customColor ?? (term.isClockOrReset ? pal.terminalClkBorder : pal.terminalBorder);
  ctx.lineWidth = active ? 2 : 1.1;
  ctx.stroke();

  ctx.fillStyle = active ? '#fef9c3' : pal.terminalText;
  ctx.font = '600 9.5px "JetBrains Mono", "Consolas", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(term.label, term.rect.x + term.rect.width / 2, term.rect.y + term.rect.height / 2 + 0.5);

  ctx.restore();
}

export function renderCanvas(ctx: CanvasRenderingContext2D, data: RenderContextData): void {
  const { layout, camera, width, height, theme, selection, highlight, hover, customColors, dragState } = data;
  const pal = theme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;

  // Background
  ctx.save();
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, width, height);
  drawDotGrid(ctx, camera, width, height, pal.dotGrid);

  ctx.translate(camera.panX, camera.panY);
  ctx.scale(camera.zoom, camera.zoom);

  const selectedModSet = new Set(selection.modules);
  const selectedNetSet = new Set(selection.nets);
  const hasHighlight = highlight.modules.size > 0 || highlight.nets.size > 0;
  const hoveredNetPath =
    hover.kind === 'wire' || hover.kind === 'terminal' ? hover.netPath : undefined;

  // 1. Subtle container nodes sorted shallowest -> deepest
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

  // 1b. Custom Virtual Hierarchy frames (drawn above containers, behind member nodes)
  for (const vg of layout.virtualGroups) {
    drawVirtualGroup(ctx, vg, pal, camera.zoom);
  }

  // 2. Live column drop-zone overlay when constrained-dragging modules
  if (dragState?.dropTarget) {
    const dt = dragState.dropTarget;
    ctx.save();
    roundRect(ctx, dt.guideRect.x, dt.guideRect.y, dt.guideRect.width, dt.guideRect.height, 10);
    ctx.fillStyle = pal.guideFill;
    ctx.fill();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = pal.guideStroke;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);

    // Horizontal insertion indicator line
    ctx.strokeStyle = pal.selectionStroke;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(dt.guideRect.x + 8, dt.insertY);
    ctx.lineTo(dt.guideRect.x + dt.guideRect.width - 8, dt.insertY);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Leaf & collapsed nodes (drawn beneath active wires? No — beneath hovered/highlighted wires, above containers)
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

  // 4. Wires: passive wires first, active/hovered/highlighted wires on top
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

  // 5. Virtual Terminal badges (hovering ANY matching terminal cross-highlights ALL terminals with same netPath!)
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

  ctx.restore();
}
