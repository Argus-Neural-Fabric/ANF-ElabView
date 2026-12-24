import type {
  CompositeField,
  DesignIR,
  DesignIndex,
  ModuleInstance,
  NetDecl,
  PortTypeRef,
} from './types';
import { isCompositeType, makeBusKey } from './types';

export type ValidationResult =
  | { ok: true; design: DesignIR }
  | { ok: false; errors: string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validatePortType(raw: unknown, ctx: string, errors: string[]): void {
  if (!isRecord(raw)) {
    errors.push(`${ctx}: type must be an object`);
    return;
  }
  const kind = raw.kind;
  if (kind === 'scalar') {
    if (raw.width !== 1) {
      errors.push(`${ctx}: scalar width must be 1`);
    }
    return;
  }
  if (kind === 'vector') {
    if (typeof raw.width !== 'number' || raw.width < 1) {
      errors.push(`${ctx}: vector width must be a positive number`);
    }
    if (typeof raw.msb !== 'number' || typeof raw.lsb !== 'number') {
      errors.push(`${ctx}: vector msb and lsb must be numbers`);
    }
    return;
  }
  if (kind === 'struct' || kind === 'interface') {
    if (typeof raw.width !== 'number' || raw.width < 0) {
      errors.push(`${ctx}: ${kind} width must be a non-negative number`);
    }
    if (!Array.isArray(raw.fields)) {
      errors.push(`${ctx}: ${kind} fields must be an array`);
      return;
    }
    if (kind === 'struct' && typeof raw.typeName !== 'string') {
      errors.push(`${ctx}: struct typeName must be a string`);
    }
    if (kind === 'interface' && typeof raw.interfaceName !== 'string') {
      errors.push(`${ctx}: interface interfaceName must be a string`);
    }
    raw.fields.forEach((field, idx) => {
      if (!isRecord(field) || typeof field.name !== 'string') {
        errors.push(`${ctx}.fields[${idx}]: field must have string name`);
        return;
      }
      validatePortType(field.type, `${ctx}.fields[${idx}] (${field.name})`, errors);
    });
    return;
  }
  errors.push(`${ctx}: unknown port type kind "${String(kind)}"`);
}

function validateModule(
  raw: unknown,
  ctx: string,
  seenPaths: Set<string>,
  errors: string[]
): void {
  if (!isRecord(raw)) {
    errors.push(`${ctx}: module instance must be an object`);
    return;
  }
  if (typeof raw.path !== 'string' || raw.path.trim() === '') {
    errors.push(`${ctx}: module path must be a non-empty string`);
    return;
  }
  if (seenPaths.has(raw.path)) {
    errors.push(`${ctx}: duplicate module path "${raw.path}"`);
  }
  seenPaths.add(raw.path);

  if (typeof raw.name !== 'string' || raw.name.trim() === '') {
    errors.push(`${ctx} (${raw.path}): name must be a non-empty string`);
  }
  if (typeof raw.moduleName !== 'string' || raw.moduleName.trim() === '') {
    errors.push(`${ctx} (${raw.path}): moduleName must be a non-empty string`);
  }
  if (!Array.isArray(raw.params)) {
    errors.push(`${ctx} (${raw.path}): params must be an array`);
  } else {
    raw.params.forEach((p, idx) => {
      if (!isRecord(p) || typeof p.name !== 'string') {
        errors.push(`${ctx} (${raw.path}).params[${idx}]: invalid parameter`);
      }
    });
  }
  if (!Array.isArray(raw.ports)) {
    errors.push(`${ctx} (${raw.path}): ports must be an array`);
  } else {
    raw.ports.forEach((port, idx) => {
      if (!isRecord(port) || typeof port.name !== 'string') {
        errors.push(`${ctx} (${raw.path}).ports[${idx}]: invalid port`);
        return;
      }
      if (port.direction !== 'input' && port.direction !== 'output' && port.direction !== 'inout') {
        errors.push(`${ctx} (${raw.path}).ports[${idx}]: invalid direction "${String(port.direction)}"`);
      }
      validatePortType(port.type, `${ctx} (${raw.path}).ports[${idx}] (${port.name})`, errors);
    });
  }
  if (!Array.isArray(raw.children)) {
    errors.push(`${ctx} (${raw.path}): children must be an array`);
  } else {
    raw.children.forEach((child, idx) => {
      validateModule(child, `${ctx}.children[${idx}]`, seenPaths, errors);
    });
  }
}

function validateNet(
  raw: unknown,
  ctx: string,
  seenNetPaths: Set<string>,
  knownModulePaths: Set<string>,
  errors: string[]
): void {
  if (!isRecord(raw)) {
    errors.push(`${ctx}: net must be an object`);
    return;
  }
  if (typeof raw.path !== 'string' || raw.path.trim() === '') {
    errors.push(`${ctx}: net path must be a non-empty string`);
    return;
  }
  if (seenNetPaths.has(raw.path)) {
    errors.push(`${ctx}: duplicate net path "${raw.path}"`);
  }
  seenNetPaths.add(raw.path);

  if (typeof raw.name !== 'string' || raw.name.trim() === '') {
    errors.push(`${ctx} (${raw.path}): net name must be a non-empty string`);
  }
  if (raw.kind !== 'signal' && raw.kind !== 'param') {
    errors.push(`${ctx} (${raw.path}): net kind must be "signal" or "param"`);
  }
  if (typeof raw.bitWidth !== 'number' || raw.bitWidth < 0) {
    errors.push(`${ctx} (${raw.path}): bitWidth must be a non-negative number`);
  }
  if (!Array.isArray(raw.endpoints)) {
    errors.push(`${ctx} (${raw.path}): endpoints must be an array`);
  } else {
    raw.endpoints.forEach((ep, idx) => {
      if (!isRecord(ep) || typeof ep.modulePath !== 'string' || typeof ep.portName !== 'string') {
        errors.push(`${ctx} (${raw.path}).endpoints[${idx}]: invalid endpoint`);
        return;
      }
      if (!knownModulePaths.has(ep.modulePath)) {
        errors.push(`${ctx} (${raw.path}).endpoints[${idx}]: unknown modulePath "${ep.modulePath}"`);
      }
    });
  }
  if (raw.busMembers !== undefined) {
    if (!Array.isArray(raw.busMembers)) {
      errors.push(`${ctx} (${raw.path}): busMembers must be an array`);
    } else {
      raw.busMembers.forEach((member, idx) => {
        validateNet(member, `${ctx}.busMembers[${idx}]`, seenNetPaths, knownModulePaths, errors);
      });
    }
  }
}

export function validateDesignIR(raw: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isRecord(raw)) {
    return { ok: false, errors: ['Design IR must be a JSON object'] };
  }
  if (raw.schemaVersion !== '1.0') {
    errors.push(`Unsupported schemaVersion "${String(raw.schemaVersion)}"; expected "1.0"`);
  }
  if (typeof raw.designName !== 'string' || raw.designName.trim() === '') {
    errors.push('designName must be a non-empty string');
  }
  if (typeof raw.topPath !== 'string' || raw.topPath.trim() === '') {
    errors.push('topPath must be a non-empty string');
  }
  if (!isRecord(raw.parameterOverrides)) {
    errors.push('parameterOverrides must be an object');
  }
  if (!isRecord(raw.sources)) {
    errors.push('sources must be an object');
  }

  const seenModulePaths = new Set<string>();
  validateModule(raw.root, 'root', seenModulePaths, errors);

  if (typeof raw.topPath === 'string' && !seenModulePaths.has(raw.topPath)) {
    errors.push(`topPath "${raw.topPath}" not found in module hierarchy`);
  }

  const seenNetPaths = new Set<string>();
  if (!Array.isArray(raw.nets)) {
    errors.push('nets must be an array');
  } else {
    raw.nets.forEach((net, idx) => {
      validateNet(net, `nets[${idx}]`, seenNetPaths, seenModulePaths, errors);
    });
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, design: raw as unknown as DesignIR };
}

function indexCompositeFields(
  modulePath: string,
  portName: string,
  parentFieldPath: string,
  type: PortTypeRef,
  busPortByKey: Map<string, { modulePath: string; portName: string; fieldPath: string; type: PortTypeRef }>
): void {
  if (!isCompositeType(type)) return;
  const key = makeBusKey(modulePath, portName, parentFieldPath);
  busPortByKey.set(key, { modulePath, portName, fieldPath: parentFieldPath, type });
  for (const field of type.fields as CompositeField[]) {
    const childPath = parentFieldPath ? `${parentFieldPath}.${field.name}` : field.name;
    indexCompositeFields(modulePath, portName, childPath, field.type, busPortByKey);
  }
}

export function buildDesignIndex(design: DesignIR): DesignIndex {
  const moduleByPath = new Map<string, ModuleInstance>();
  const parentByPath = new Map<string, string | null>();
  const depthByPath = new Map<string, number>();
  const netByPath = new Map<string, NetDecl>();
  const allNetByPath = new Map<string, NetDecl>();
  const parentNetByMemberPath = new Map<string, string>();
  const netsByModulePath = new Map<string, NetDecl[]>();
  const allModulePaths: string[] = [];
  const descendantCountByPath = new Map<string, number>();
  const busPortByKey = new Map<
    string,
    { modulePath: string; portName: string; fieldPath: string; type: PortTypeRef }
  >();

  const walk = (mod: ModuleInstance, parentPath: string | null, depth: number): number => {
    moduleByPath.set(mod.path, mod);
    parentByPath.set(mod.path, parentPath);
    depthByPath.set(mod.path, depth);
    allModulePaths.push(mod.path);
    netsByModulePath.set(mod.path, []);

    for (const port of mod.ports) {
      indexCompositeFields(mod.path, port.name, '', port.type, busPortByKey);
    }

    let descendants = 0;
    for (const child of mod.children) {
      descendants += 1 + walk(child, mod.path, depth + 1);
    }
    descendantCountByPath.set(mod.path, descendants);
    return descendants;
  };

  walk(design.root, null, 0);

  const registerNet = (net: NetDecl, parentNetPath: string | null) => {
    allNetByPath.set(net.path, net);
    if (parentNetPath === null) {
      netByPath.set(net.path, net);
    } else {
      parentNetByMemberPath.set(net.path, parentNetPath);
    }
    const seenMods = new Set<string>();
    for (const ep of net.endpoints) {
      if (seenMods.has(ep.modulePath)) continue;
      seenMods.add(ep.modulePath);
      const list = netsByModulePath.get(ep.modulePath);
      if (list) list.push(net);
    }
    if (net.busMembers) {
      for (const member of net.busMembers) {
        registerNet(member, net.path);
      }
    }
  };

  for (const net of design.nets) {
    registerNet(net, null);
  }

  return {
    moduleByPath,
    parentByPath,
    depthByPath,
    netByPath,
    allNetByPath,
    parentNetByMemberPath,
    netsByModulePath,
    allModulePaths,
    descendantCountByPath,
    busPortByKey,
  };
}

export function isAncestorPath(ancestor: string, candidate: string, index: DesignIndex): boolean {
  let curr = index.parentByPath.get(candidate) ?? null;
  while (curr !== null) {
    if (curr === ancestor) return true;
    curr = index.parentByPath.get(curr) ?? null;
  }
  return false;
}
