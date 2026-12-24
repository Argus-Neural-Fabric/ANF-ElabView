import type { PortTypeRef, Side, SideDisplayMode } from '../ir/types';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface PinLayout {
  /** Stable identifier: `${modulePath}::${side}::${portName}[::${fieldPath}]` or compressed sentinel. */
  id: string;
  modulePath: string;
  side: Side;
  portName: string;
  /** Non-empty for expanded sub-fields of a composite Bus port. */
  fieldPath: string;
  label: string;
  typeLabel: string;
  bitWidth: number;
  isBus: boolean;
  isBusExpanded: boolean;
  busKey?: string;
  depth: number;
  parentBusKey?: string;
  isCompressedArrow: boolean;
  compressedCount?: number;
  isClockOrReset?: boolean;
  type?: PortTypeRef;
  /** World-space anchor point where wires attach (on node edge). */
  anchor: Point;
  /** World-space clickable hit box for the pin/chevron label. */
  hitRect: Rect;
  /** World-space clickable hit box for the bus expand/collapse chevron (if isBus). */
  busToggleRect?: Rect;
}

export interface ColumnGuide {
  containerPath: string;
  colIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** World Y slots representing insertion positions within this column. */
  slots: Array<{ order: number; y: number; modulePath?: string }>;
}

export interface NodeLayout {
  path: string;
  parentPath: string | null;
  depth: number;
  name: string;
  moduleName: string;
  wrappedTitle: string[];
  hasChildren: boolean;
  isCollapsed: boolean;
  isLeaf: boolean;
  isBlackbox?: boolean;
  rect: Rect;
  collapseBtnRect?: Rect;
  paramPillRect?: Rect;
  paramCount: number;
  overriddenParamCount: number;
  sideModes: Record<Side, SideDisplayMode>;
  pins: PinLayout[];
  /** Pins indexed quickly by lookup key `portName` or `portName::fieldPath`. */
  pinMap: Map<string, PinLayout>;
  compressedPinBySide: Partial<Record<Side, PinLayout>>;
  childColumnCount: number;
}

export interface VirtualGroupLayout {
  id: string;
  name: string;
  memberPaths: string[];
  rect: Rect;
  color: string;
  isFromRule: boolean;
}

export interface RoutedWire {
  netPath: string;
  /** Parent bus net path when this wire is an expanded busMember. */
  parentNetPath?: string;
  /** Member leaf net paths when this wire represents a collapsed Custom Bus bundle. */
  customBusId?: string;
  customBusMemberCount?: number;
  customBusColor?: string;
  customBusMemberPaths?: string[];
  name: string;
  kind: 'signal' | 'param';
  bitWidth: number;
  typeName?: string;
  isBus: boolean;
  isFeedback: boolean;
  isClockOrReset: boolean;
  fromAnchor: Point;
  toAnchor: Point;
  fromModulePath: string;
  toModulePath: string;
  points: Point[];
  labelPos: Point;
}

export interface TerminalBadge {
  id: string;
  netPath: string;
  label: string;
  modulePath: string;
  portName: string;
  side: Side;
  anchor: Point;
  rect: Rect;
  isClockOrReset: boolean;
}

export interface LayoutResult {
  nodes: NodeLayout[];
  nodeByPath: Map<string, NodeLayout>;
  columnGuides: ColumnGuide[];
  virtualGroups: VirtualGroupLayout[];
  wires: RoutedWire[];
  terminals: TerminalBadge[];
  bounds: Rect;
}

export interface LayoutConfig {
  minNodeWidth: number;
  maxNodeWidth: number;
  minColWidth: number;
  colPadX: number;
  rowGapY: number;
  containerPadX: number;
  containerPadTop: number;
  containerPadBottom: number;
  pinPitch: number;
  headerHeight: number;
  inoutStripHeight: number;
}

export const DEFAULT_LAYOUT_CONFIG: LayoutConfig = {
  minNodeWidth: 158,
  maxNodeWidth: 268,
  minColWidth: 176,
  colPadX: 36,
  rowGapY: 28,
  containerPadX: 44,
  containerPadTop: 58,
  containerPadBottom: 40,
  pinPitch: 20,
  headerHeight: 34,
  inoutStripHeight: 26,
};
