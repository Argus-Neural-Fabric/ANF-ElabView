import type { DesignIR, DesignIndex, NetDecl, NetEndpoint, Side } from '../ir/types';
import { makeBusKey } from '../ir/types';
import {
  DEFAULT_CUSTOM_BUS_COLOR,
  isBusRef,
  parseBusRef,
  resolveCustomBusLeafNets,
  type CustomBusDef,
} from '../state/viewState';
import type { NodeLayout, PinLayout, Point, Rect, RoutedWire, TerminalBadge } from './types';

interface ResolvedEndpoint {
  modulePath: string;
  pin: PinLayout;
  node: NodeLayout;
  originalEndpoint: NetEndpoint;
  /** True if the endpoint rolled up to a collapsed ancestor container. */
  rolledUp: boolean;
}

function resolveEndpoint(
  ep: NetEndpoint,
  index: DesignIndex,
  nodeByPath: Map<string, NodeLayout>
): ResolvedEndpoint | null {
  let currPath: string | null = ep.modulePath;
  let rolledUp = false;

  while (currPath !== null) {
    const node = nodeByPath.get(currPath);
    if (node) {
      // Exact pin (with fieldPath if present)
      if (!rolledUp && ep.fieldPath) {
        const subPin = node.pinMap.get(`${ep.portName}::${ep.fieldPath}`);
        if (subPin) {
          return { modulePath: currPath, pin: subPin, node, originalEndpoint: ep, rolledUp };
        }
      }

      // Direct port pin
      if (!rolledUp) {
        const directPin = node.pinMap.get(ep.portName);
        if (directPin) {
          return { modulePath: currPath, pin: directPin, node, originalEndpoint: ep, rolledUp };
        }
      }

      // Fallback to compressed side arrow if that side is compressed
      const side: Side = ep.direction === 'param' ? 'param' : (ep.direction ?? 'input');
      const compressed = node.compressedPinBySide[side];
      if (compressed) {
        return { modulePath: currPath, pin: compressed, node, originalEndpoint: ep, rolledUp };
      }

      // Hidden side — suppress wire for this endpoint
      if (!rolledUp && node.sideModes[side] === 'hidden') {
        return null;
      }

      // If rolled up to a collapsed container, attach cleanly to its matching side midpoint
      if (rolledUp) {
        const fallbackPin: PinLayout = {
          id: `${node.path}::${side}::__rollup__`,
          modulePath: node.path,
          side,
          portName: ep.portName,
          fieldPath: '',
          label: ep.portName,
          typeLabel: '',
          bitWidth: 1,
          isBus: false,
          isBusExpanded: false,
          depth: 0,
          isCompressedArrow: false,
          anchor:
            side === 'input'
              ? { x: node.rect.x, y: node.rect.y + Math.round(node.rect.height / 2) }
              : side === 'output'
              ? { x: node.rect.x + node.rect.width, y: node.rect.y + Math.round(node.rect.height / 2) }
              : side === 'param'
              ? { x: node.rect.x + Math.round(node.rect.width / 2), y: node.rect.y }
              : { x: node.rect.x + Math.round(node.rect.width / 2), y: node.rect.y + node.rect.height },
          hitRect: { x: 0, y: 0, width: 0, height: 0 },
        };
        return { modulePath: currPath, pin: fallbackPin, node, originalEndpoint: ep, rolledUp };
      }

      return null;
    }

    currPath = index.parentByPath.get(currPath) ?? null;
    rolledUp = true;
  }

  return null;
}

function buildOrthogonalPoints(
  from: ResolvedEndpoint,
  to: ResolvedEndpoint,
  isFeedback: boolean,
  isParam: boolean,
  trackIdx: number,
  sameContainerParent: boolean
): { points: Point[]; labelPos: Point } {
  const a = from.pin.anchor;
  const b = to.pin.anchor;
  const trackOffset = ((trackIdx % 7) - 3) * 7;

  // Top-edge parameter inheritance wire
  if (isParam) {
    const laneY = Math.min(a.y, b.y) - 18 - (trackIdx % 5) * 9;
    const points: Point[] = [
      { x: a.x, y: a.y },
      { x: a.x, y: laneY },
      { x: b.x, y: laneY },
      { x: b.x, y: b.y },
    ];
    return { points, labelPos: { x: Math.round((a.x + b.x) / 2), y: laneY - 6 } };
  }

  // Bottom-edge inout wire
  if (from.pin.side === 'inout' || to.pin.side === 'inout') {
    const laneY = Math.max(a.y, b.y) + 18 + (trackIdx % 4) * 8;
    const points: Point[] = [
      { x: a.x, y: a.y },
      { x: a.x, y: laneY },
      { x: b.x, y: laneY },
      { x: b.x, y: b.y },
    ];
    return { points, labelPos: { x: Math.round((a.x + b.x) / 2), y: laneY - 6 } };
  }

  // Vertical stack link (e.g. systolic PE[r][c].psum_out -> PE[r+1][c].psum_in)
  const isVerticalNeighbor =
    from.pin.side === 'output' &&
    to.pin.side === 'input' &&
    sameContainerParent &&
    b.y > from.node.rect.y + from.node.rect.height - 4 &&
    Math.abs(from.node.rect.x - to.node.rect.x) < 28;

  if (isVerticalNeighbor) {
    const stubR = Math.round(from.node.rect.x + from.node.rect.width + 10 + (trackIdx % 2) * 5);
    const stubL = Math.round(to.node.rect.x - 10 - (trackIdx % 2) * 5);
    const midY = Math.round((from.node.rect.y + from.node.rect.height + to.node.rect.y) / 2);
    const points: Point[] = [
      { x: a.x, y: a.y },
      { x: stubR, y: a.y },
      { x: stubR, y: midY },
      { x: stubL, y: midY },
      { x: stubL, y: b.y },
      { x: b.x, y: b.y },
    ];
    return { points, labelPos: { x: Math.round((stubR + stubL) / 2), y: midY - 4 } };
  }

  // Boundary pass-through (parent left input -> child left input, or child right output -> parent right output)
  const isParentToChildSameSide = from.pin.side === to.pin.side;
  if (isParentToChildSameSide) {
    const midX = Math.round((a.x + b.x) / 2 + trackOffset * 0.6);
    const points: Point[] = [
      { x: a.x, y: a.y },
      { x: midX, y: a.y },
      { x: midX, y: b.y },
      { x: b.x, y: b.y },
    ];
    return { points, labelPos: { x: midX, y: Math.round((a.y + b.y) / 2) - 5 } };
  }

  // Feedback back-edge: routes cleanly below or above nodes instead of slicing through them!
  const goingBackward = b.x < a.x + 8;
  if (isFeedback || goingBackward) {
    const stubOut = a.x + 18 + (trackIdx % 4) * 5;
    const stubIn = b.x - 18 - (trackIdx % 4) * 5;
    const topRoute = Math.min(from.node.rect.y, to.node.rect.y) - 18 - (trackIdx % 4) * 10;
    const bottomRoute =
      Math.max(from.node.rect.y + from.node.rect.height, to.node.rect.y + to.node.rect.height) +
      18 +
      (trackIdx % 4) * 10;
    // Choose whichever arc is closer to the pins
    const avgY = (a.y + b.y) / 2;
    const useTop = Math.abs(avgY - topRoute) <= Math.abs(avgY - bottomRoute);
    const laneY = useTop ? topRoute : bottomRoute;
    const points: Point[] = [
      { x: a.x, y: a.y },
      { x: stubOut, y: a.y },
      { x: stubOut, y: laneY },
      { x: stubIn, y: laneY },
      { x: stubIn, y: b.y },
      { x: b.x, y: b.y },
    ];
    return { points, labelPos: { x: Math.round((stubOut + stubIn) / 2), y: laneY - 6 } };
  }

  // Standard forward left -> right Manhattan step
  const midX = Math.round((a.x + b.x) / 2 + trackOffset);
  if (Math.abs(a.y - b.y) < 2) {
    return {
      points: [
        { x: a.x, y: a.y },
        { x: b.x, y: b.y },
      ],
      labelPos: { x: midX, y: a.y - 6 },
    };
  }
  const points: Point[] = [
    { x: a.x, y: a.y },
    { x: midX, y: a.y },
    { x: midX, y: b.y },
    { x: b.x, y: b.y },
  ];
  return { points, labelPos: { x: midX, y: Math.round((a.y + b.y) / 2) - 5 } };
}

function shouldExpandBusNet(
  net: NetDecl,
  expandedBusPaths: Record<string, true>
): boolean {
  if (!net.busMembers || net.busMembers.length === 0) return false;
  return net.endpoints.some((ep) => Boolean(expandedBusPaths[makeBusKey(ep.modulePath, ep.portName)]));
}

export function routeWiresAndTerminals(
  design: DesignIR,
  index: DesignIndex,
  nodeByPath: Map<string, NodeLayout>,
  terminalizedNets: Record<string, true>,
  expandedBusPaths: Record<string, true>,
  aliases: Record<string, string>,
  showParamWiring: boolean,
  customBuses: CustomBusDef[] = []
): { wires: RoutedWire[]; terminals: TerminalBadge[] } {
  const wires: RoutedWire[] = [];
  const terminals: TerminalBadge[] = [];
  let wireTrack = 0;

  // Map each leaf netPath to its outermost collapsed Custom Bus (if any) and color tint (if expanded)
  const nestedBusIds = new Set<string>();
  for (const b of customBuses) {
    for (const m of b.memberIds) {
      if (isBusRef(m)) nestedBusIds.add(parseBusRef(m));
    }
  }
  const activeBusByNet = new Map<string, { bus: CustomBusDef; collapsed: boolean }>();
  const assignBusOwnership = (bus: CustomBusDef, ancestorCollapsedBus: CustomBusDef | null) => {
    const owner = ancestorCollapsedBus ?? (bus.collapsed ? bus : null);
    for (const m of bus.memberIds) {
      if (isBusRef(m)) {
        const child = customBuses.find((x) => x.id === parseBusRef(m));
        if (child) assignBusOwnership(child, owner);
      } else if (!activeBusByNet.has(m)) {
        if (owner) activeBusByNet.set(m, { bus: owner, collapsed: true });
        else activeBusByNet.set(m, { bus, collapsed: false });
      }
    }
  };
  for (const b of customBuses) {
    if (!nestedBusIds.has(b.id)) assignBusOwnership(b, null);
  }
  // Fallback if a cycle prevented root discovery
  for (const b of customBuses) assignBusOwnership(b, null);

  const busColorByNet = new Map<string, string>();
  for (const b of customBuses) {
    for (const leaf of resolveCustomBusLeafNets(b.id, customBuses)) {
      if (!busColorByNet.has(leaf)) busColorByNet.set(leaf, b.color ?? DEFAULT_CUSTOM_BUS_COLOR);
    }
  }

  const processNet = (net: NetDecl, parentNetPath?: string) => {
    if (net.kind === 'param' && !showParamWiring) {
      return;
    }

    // If either side of a composite Bus net is expanded, render its member sub-wires instead!
    if (!parentNetPath && !terminalizedNets[net.path] && shouldExpandBusNet(net, expandedBusPaths)) {
      for (const member of net.busMembers ?? []) {
        processNet(member, net.path);
      }
      return;
    }

    const resolvedRaw = net.endpoints
      .map((ep) => resolveEndpoint(ep, index, nodeByPath))
      .filter((x): x is ResolvedEndpoint => x !== null);

    // Deduplicate identical (modulePath, pin.id) endpoints after rollup
    const uniqueResolved: ResolvedEndpoint[] = [];
    const seenEp = new Set<string>();
    for (const r of resolvedRaw) {
      const k = `${r.modulePath}::${r.pin.id}`;
      if (seenEp.has(k)) continue;
      seenEp.add(k);
      uniqueResolved.push(r);
    }

    if (uniqueResolved.length < 2) return;

    const displayLabel = aliases[net.path] || net.name;

    // Virtual Terminal mode: suppress physical wire and render matched named badges
    if (terminalizedNets[net.path]) {
      uniqueResolved.forEach((r, idx) => {
        // Avoid placing redundant duplicate badges on rolled-up ancestors
        if (r.rolledUp) return;
        const badgeW = Math.max(38, Math.min(88, Math.round(displayLabel.length * 6.4 + 18)));
        const badgeH = 16;
        let rx = r.pin.anchor.x;
        let ry = r.pin.anchor.y - badgeH / 2;
        if (r.pin.side === 'input') rx = r.pin.anchor.x - badgeW - 6;
        else if (r.pin.side === 'output') rx = r.pin.anchor.x + 6;
        else if (r.pin.side === 'param') {
          rx = r.pin.anchor.x - badgeW / 2;
          ry = r.pin.anchor.y - badgeH - 6;
        } else {
          rx = r.pin.anchor.x - badgeW / 2;
          ry = r.pin.anchor.y + 6;
        }
        const rect: Rect = { x: Math.round(rx), y: Math.round(ry), width: badgeW, height: badgeH };
        terminals.push({
          id: `${net.path}::term::${idx}::${r.modulePath}::${r.pin.portName}`,
          netPath: net.path,
          label: displayLabel,
          modulePath: r.modulePath,
          portName: r.pin.portName,
          side: r.pin.side,
          anchor: r.pin.anchor,
          rect,
          isClockOrReset: Boolean(net.isClockOrReset),
        });
      });
      return;
    }

    // Choose driver endpoint(s) vs sink endpoint(s)
    const isParam = net.kind === 'param';
    const isFeedbackHint = Boolean(net.isFeedbackHint);
    const isBus = Boolean(net.busMembers && net.busMembers.length > 0);

    let sources: ResolvedEndpoint[] = [];
    let sinks: ResolvedEndpoint[] = [];

    if (isParam) {
      // Top module parameter fans out to child parameter pins
      sources = [uniqueResolved[0]];
      sinks = uniqueResolved.slice(1);
    } else {
      const explicitOutputs = uniqueResolved.filter(
        (r) => r.originalEndpoint.direction === 'output' && r.node.path !== design.topPath
      );
      const topInputs = uniqueResolved.filter(
        (r) => r.originalEndpoint.direction === 'input' && r.node.path === design.topPath
      );
      if (topInputs.length > 0) {
        sources = [topInputs[0]];
        sinks = uniqueResolved.filter((r) => r !== sources[0]);
      } else if (explicitOutputs.length > 0) {
        sources = [explicitOutputs[0]];
        sinks = uniqueResolved.filter((r) => r !== sources[0]);
      } else {
        sources = [uniqueResolved[0]];
        sinks = uniqueResolved.slice(1);
      }
    }

    for (const src of sources) {
      for (const dst of sinks) {
        if (src.modulePath === dst.modulePath && src.pin.id === dst.pin.id) continue;
        // Skip internal wire if it connects a node to its own ancestor via identical rollup
        if (src.rolledUp && dst.rolledUp && src.modulePath === dst.modulePath) continue;

        const sameContainerParent =
          src.node.parentPath !== null && src.node.parentPath === dst.node.parentPath;
        const { points, labelPos } = buildOrthogonalPoints(
          src,
          dst,
          isFeedbackHint,
          isParam,
          wireTrack++,
          sameContainerParent
        );

        const ownerInfo = activeBusByNet.get(net.path);
        const busTint = busColorByNet.get(net.path);

        wires.push({
          netPath: net.path,
          parentNetPath,
          customBusId: ownerInfo?.bus.id,
          customBusColor: ownerInfo ? (ownerInfo.bus.color ?? DEFAULT_CUSTOM_BUS_COLOR) : busTint,
          name: displayLabel,
          kind: net.kind,
          bitWidth: net.bitWidth,
          typeName: net.typeName,
          isBus: isBus || Boolean(ownerInfo),
          isFeedback: isFeedbackHint || (!isParam && dst.pin.anchor.x < src.pin.anchor.x + 8 && src.pin.side === 'output' && dst.pin.side === 'input'),
          isClockOrReset: Boolean(net.isClockOrReset),
          fromAnchor: src.pin.anchor,
          toAnchor: dst.pin.anchor,
          fromModulePath: src.modulePath,
          toModulePath: dst.modulePath,
          points,
          labelPos,
        });
      }
    }
  };

  for (const net of design.nets) {
    processNet(net);
  }

  // Collapse member wires belonging to collapsed Custom Buses into bundled Bus wires
  const hasCollapsedCustomBus = customBuses.some((b) => b.collapsed);
  if (!hasCollapsedCustomBus) {
    return { wires, terminals };
  }

  const finalWires: RoutedWire[] = [];
  const bundledGroups = new Map<string, RoutedWire[]>();
  const collapsedBusIds = new Set(
    Array.from(activeBusByNet.values())
      .filter((v) => v.collapsed)
      .map((v) => v.bus.id)
  );

  for (const w of wires) {
    if (w.customBusId && collapsedBusIds.has(w.customBusId)) {
      const groupKey = `${w.customBusId}::${w.fromModulePath}->${w.toModulePath}`;
      const list = bundledGroups.get(groupKey);
      if (list) list.push(w);
      else bundledGroups.set(groupKey, [w]);
    } else {
      finalWires.push(w);
    }
  }

  for (const [, members] of bundledGroups) {
    const rep = members[0];
    const bus = customBuses.find((b) => b.id === rep.customBusId);
    const busName = bus?.name ?? rep.name;
    const memberPaths = Array.from(new Set(members.map((m) => m.netPath)));
    const totalBits = members.reduce((s, m) => s + m.bitWidth, 0);
    finalWires.push({
      ...rep,
      name: `${busName} (${memberPaths.length})`,
      bitWidth: totalBits,
      isBus: true,
      customBusId: rep.customBusId,
      customBusMemberCount: memberPaths.length,
      customBusColor: bus?.color ?? DEFAULT_CUSTOM_BUS_COLOR,
      customBusMemberPaths: memberPaths,
    });
  }

  return { wires: finalWires, terminals };
}
