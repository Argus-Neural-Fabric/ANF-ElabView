export type PortDirection = 'input' | 'output' | 'inout';

export type Side = 'input' | 'output' | 'param' | 'inout';

export type SideDisplayMode = 'expanded' | 'compressed' | 'hidden';

export interface SourceLoc {
  file: string;
  line: number;
  col: number;
  endLine?: number;
}

export interface SourceFile {
  path: string;
  language: 'systemverilog' | 'verilog' | 'vhdl' | 'unknown';
  content: string;
}

export interface CompositeField {
  name: string;
  /** Optional relative direction within an interface modport; defaults to parent port direction. */
  direction?: PortDirection;
  type: PortTypeRef;
}

export type PortTypeRef =
  | {
      kind: 'scalar';
      typeName?: string;
      width: 1;
    }
  | {
      kind: 'vector';
      typeName?: string;
      msb: number;
      lsb: number;
      width: number;
    }
  | {
      kind: 'struct';
      typeName: string;
      packed: boolean;
      width: number;
      fields: CompositeField[];
    }
  | {
      kind: 'interface';
      interfaceName: string;
      modport?: string;
      width: number;
      fields: CompositeField[];
    };

export interface ParamDecl {
  name: string;
  typeName?: string;
  value: string | number;
  defaultValue?: string | number;
  overridden?: boolean;
  /** UI metadata for editable top-level parameter overrides. */
  editable?: boolean;
  min?: number;
  max?: number;
  step?: number;
  description?: string;
  sourceLoc?: SourceLoc;
}

export interface PortDecl {
  name: string;
  direction: PortDirection;
  type: PortTypeRef;
  isClockOrReset?: boolean;
  sourceLoc?: SourceLoc;
}

export interface ArrayCoords {
  group: string;
  row: number;
  col: number;
}

export interface ModuleInstance {
  path: string;
  name: string;
  moduleName: string;
  /** True for unresolved vendor primitives / blackboxes (e.g. xpm_memory_sdpram, DSP48E2). */
  isBlackbox?: boolean;
  arrayCoords?: ArrayCoords;
  params: ParamDecl[];
  ports: PortDecl[];
  children: ModuleInstance[];
  sourceLoc?: SourceLoc;
}

export interface NetEndpoint {
  modulePath: string;
  portName: string;
  /** Optional dot-separated field path inside a struct or interface port (e.g. "meta.tag"). */
  fieldPath?: string;
  /** Optional explicit direction override at this endpoint (e.g. for interface modports). */
  direction?: PortDirection | 'param';
}

export interface NetDecl {
  path: string;
  name: string;
  kind: 'signal' | 'param';
  bitWidth: number;
  typeName?: string;
  endpoints: NetEndpoint[];
  isClockOrReset?: boolean;
  isFeedbackHint?: boolean;
  /** Sub-signals carried inside a composite Bus (interface / packed struct). */
  busMembers?: NetDecl[];
}

export interface DesignIR {
  schemaVersion: '1.0';
  designName: string;
  topPath: string;
  parameterOverrides: Record<string, number | string>;
  root: ModuleInstance;
  nets: NetDecl[];
  sources: Record<string, SourceFile>;
  metadata?: {
    generator?: string;
    elaboratedAt?: string;
    demoId?: string;
    description?: string;
    diagnostics?: {
      errorCount: number;
      warningCount: number;
      blackboxCount: number;
      blackboxes: string[];
    };
  };
}

export interface DesignIndex {
  moduleByPath: Map<string, ModuleInstance>;
  parentByPath: Map<string, string | null>;
  depthByPath: Map<string, number>;
  netByPath: Map<string, NetDecl>;
  /** Includes top-level nets and nested busMembers so any net path resolves cleanly. */
  allNetByPath: Map<string, NetDecl>;
  parentNetByMemberPath: Map<string, string>;
  netsByModulePath: Map<string, NetDecl[]>;
  allModulePaths: string[];
  descendantCountByPath: Map<string, number>;
  busPortByKey: Map<string, { modulePath: string; portName: string; fieldPath: string; type: PortTypeRef }>;
}

export function isCompositeType(type: PortTypeRef): type is Extract<PortTypeRef, { kind: 'struct' | 'interface' }> {
  return type.kind === 'struct' || type.kind === 'interface';
}

export function formatPortTypeLabel(type: PortTypeRef): string {
  switch (type.kind) {
    case 'scalar':
      return type.typeName ?? 'logic';
    case 'vector':
      return type.typeName ? `${type.typeName}[${type.msb}:${type.lsb}]` : `[${type.msb}:${type.lsb}]`;
    case 'struct':
      return type.typeName;
    case 'interface':
      return type.modport ? `${type.interfaceName}.${type.modport}` : type.interfaceName;
  }
}

export function makeBusKey(modulePath: string, portName: string, fieldPath = ''): string {
  return fieldPath ? `${modulePath}::${portName}::${fieldPath}` : `${modulePath}::${portName}`;
}
