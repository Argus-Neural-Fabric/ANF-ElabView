import type { CompositeField, ModuleInstance, PortDecl, PortTypeRef, Side, SideDisplayMode } from '../ir/types';
import { formatPortTypeLabel, isCompositeType, makeBusKey } from '../ir/types';
import type { PinLayout } from './types';

export interface ExpandedPinSpec {
  id: string;
  modulePath: string;
  side: Side;
  portName: string;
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
}

export interface SidePinGroups {
  input: ExpandedPinSpec[];
  output: ExpandedPinSpec[];
  param: ExpandedPinSpec[];
  inout: ExpandedPinSpec[];
  sideModes: Record<Side, SideDisplayMode>;
}

function expandTypeFields(
  modulePath: string,
  portName: string,
  parentFieldPath: string,
  side: Side,
  type: PortTypeRef,
  depth: number,
  parentBusKey: string | undefined,
  expandedBusPaths: Record<string, true>,
  out: ExpandedPinSpec[]
): void {
  if (!isCompositeType(type)) return;
  for (const field of type.fields as CompositeField[]) {
    const fieldPath = parentFieldPath ? `${parentFieldPath}.${field.name}` : field.name;
    const isBus = isCompositeType(field.type);
    const busKey = isBus ? makeBusKey(modulePath, portName, fieldPath) : undefined;
    const isExpanded = busKey ? Boolean(expandedBusPaths[busKey]) : false;

    out.push({
      id: `${modulePath}::${side}::${portName}::${fieldPath}`,
      modulePath,
      side,
      portName,
      fieldPath,
      label: field.name,
      typeLabel: formatPortTypeLabel(field.type),
      bitWidth: field.type.width,
      isBus,
      isBusExpanded: isExpanded,
      busKey,
      depth,
      parentBusKey,
      isCompressedArrow: false,
      type: field.type,
    });

    if (isBus && isExpanded) {
      expandTypeFields(
        modulePath,
        portName,
        fieldPath,
        side,
        field.type,
        depth + 1,
        busKey,
        expandedBusPaths,
        out
      );
    }
  }
}

function expandPortsForSide(
  mod: ModuleInstance,
  side: Exclude<Side, 'param'>,
  ports: PortDecl[],
  expandedBusPaths: Record<string, true>
): ExpandedPinSpec[] {
  const specs: ExpandedPinSpec[] = [];
  for (const port of ports) {
    const isBus = isCompositeType(port.type);
    const busKey = isBus ? makeBusKey(mod.path, port.name) : undefined;
    const isExpanded = busKey ? Boolean(expandedBusPaths[busKey]) : false;

    specs.push({
      id: `${mod.path}::${side}::${port.name}`,
      modulePath: mod.path,
      side,
      portName: port.name,
      fieldPath: '',
      label: port.name,
      typeLabel: formatPortTypeLabel(port.type),
      bitWidth: port.type.width,
      isBus,
      isBusExpanded: isExpanded,
      busKey,
      depth: 0,
      isCompressedArrow: false,
      isClockOrReset: port.isClockOrReset,
      type: port.type,
    });

    if (isBus && isExpanded) {
      expandTypeFields(
        mod.path,
        port.name,
        '',
        side,
        port.type,
        1,
        busKey,
        expandedBusPaths,
        specs
      );
    }
  }
  return specs;
}

function compressIfNeeded(
  modPath: string,
  side: Side,
  specs: ExpandedPinSpec[],
  mode: SideDisplayMode
): ExpandedPinSpec[] {
  if (mode === 'hidden') return [];
  if (mode === 'compressed') {
    if (specs.length === 0) return [];
    const totalBits = specs.reduce((acc, s) => acc + (s.depth === 0 ? s.bitWidth : 0), 0);
    return [
      {
        id: `${modPath}::${side}::__compressed__`,
        modulePath: modPath,
        side,
        portName: '__compressed__',
        fieldPath: '',
        label: `${specs.filter((s) => s.depth === 0).length} ${side}`,
        typeLabel: `${totalBits}b`,
        bitWidth: totalBits,
        isBus: false,
        isBusExpanded: false,
        depth: 0,
        isCompressedArrow: true,
        compressedCount: specs.filter((s) => s.depth === 0).length,
      },
    ];
  }
  return specs;
}

export function buildSidePinGroups(
  mod: ModuleInstance,
  sideModeOverrides: Partial<Record<Side, SideDisplayMode>> | undefined,
  expandedBusPaths: Record<string, true>,
  showParamWiring: boolean
): SidePinGroups {
  const sideModes: Record<Side, SideDisplayMode> = {
    input: sideModeOverrides?.input ?? 'expanded',
    output: sideModeOverrides?.output ?? 'expanded',
    param: sideModeOverrides?.param ?? (showParamWiring ? 'expanded' : 'hidden'),
    inout: sideModeOverrides?.inout ?? 'expanded',
  };

  // If showParamWiring is explicitly off and user didn't force param mode, hide physical param pins.
  const effectiveParamMode: SideDisplayMode =
    !showParamWiring && !sideModeOverrides?.param ? 'hidden' : sideModes.param;
  sideModes.param = effectiveParamMode;

  const inputPorts = mod.ports.filter((p) => p.direction === 'input');
  const outputPorts = mod.ports.filter((p) => p.direction === 'output');
  const inoutPorts = mod.ports.filter((p) => p.direction === 'inout');

  const rawInput = expandPortsForSide(mod, 'input', inputPorts, expandedBusPaths);
  const rawOutput = expandPortsForSide(mod, 'output', outputPorts, expandedBusPaths);
  const rawInout = expandPortsForSide(mod, 'inout', inoutPorts, expandedBusPaths);
  const rawParam: ExpandedPinSpec[] = mod.params.map((p) => ({
    id: `${mod.path}::param::${p.name}`,
    modulePath: mod.path,
    side: 'param',
    portName: p.name,
    fieldPath: '',
    label: p.name,
    typeLabel: String(p.value),
    bitWidth: 32,
    isBus: false,
    isBusExpanded: false,
    depth: 0,
    isCompressedArrow: false,
  }));

  return {
    input: compressIfNeeded(mod.path, 'input', rawInput, sideModes.input),
    output: compressIfNeeded(mod.path, 'output', rawOutput, sideModes.output),
    param: compressIfNeeded(mod.path, 'param', rawParam, sideModes.param),
    inout: compressIfNeeded(mod.path, 'inout', rawInout, sideModes.inout),
    sideModes,
  };
}

export function registerPinLookup(
  pin: PinLayout,
  pinMap: Map<string, PinLayout>,
  compressedPinBySide: Partial<Record<Side, PinLayout>>
): void {
  if (pin.isCompressedArrow) {
    compressedPinBySide[pin.side] = pin;
    return;
  }
  const key = pin.fieldPath ? `${pin.portName}::${pin.fieldPath}` : pin.portName;
  pinMap.set(key, pin);
}
