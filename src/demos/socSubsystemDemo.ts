import type { DesignIR, ModuleInstance, NetDecl, PortTypeRef, SourceFile } from '../ir/types';

function vec(msb: number, lsb = 0): PortTypeRef {
  return { kind: 'vector', typeName: 'logic', msb, lsb, width: msb - lsb + 1 };
}

function scalar(): PortTypeRef {
  return { kind: 'scalar', typeName: 'logic', width: 1 };
}

function makeAxiLite(modport: 'master' | 'slave', addrW: number, dataW: number): PortTypeRef {
  const isM = modport === 'master';
  return {
    kind: 'interface',
    interfaceName: 'axi_lite_if',
    modport,
    width: addrW * 2 + dataW * 2 + 12,
    fields: [
      { name: 'awaddr', direction: isM ? 'output' : 'input', type: vec(addrW - 1) },
      { name: 'awvalid', direction: isM ? 'output' : 'input', type: scalar() },
      { name: 'awready', direction: isM ? 'input' : 'output', type: scalar() },
      { name: 'wdata', direction: isM ? 'output' : 'input', type: vec(dataW - 1) },
      { name: 'wvalid', direction: isM ? 'output' : 'input', type: scalar() },
      { name: 'bresp', direction: isM ? 'input' : 'output', type: vec(1) },
      { name: 'araddr', direction: isM ? 'output' : 'input', type: vec(addrW - 1) },
      { name: 'rdata', direction: isM ? 'input' : 'output', type: vec(dataW - 1) },
    ],
  };
}

function makeCmdDesc(addrW: number): PortTypeRef {
  return {
    kind: 'struct',
    typeName: 'cmd_desc_t',
    packed: true,
    width: addrW + 24,
    fields: [
      { name: 'opcode', type: vec(7) },
      { name: 'addr', type: vec(addrW - 1) },
      {
        name: 'flags',
        type: {
          kind: 'struct',
          typeName: 'cmd_flags_t',
          packed: true,
          width: 16,
          fields: [
            { name: 'len', type: vec(11) },
            { name: 'irq_en', type: scalar() },
            { name: 'sync', type: scalar() },
            { name: 'prio', type: vec(1) },
          ],
        },
      },
    ],
  };
}

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
  const n = typeof raw === 'number' ? Math.round(raw) : typeof raw === 'string' ? parseInt(raw, 10) : fallback;
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function elaborateSocSubsystem(overrides: Record<string, number | string> = {}): DesignIR {
  const addrW = clampInt(overrides.ADDR_W, 32, 16, 64);
  const dataW = clampInt(overrides.DATA_W, 64, 32, 128);
  const axiM = makeAxiLite('master', addrW, dataW);
  const axiS = makeAxiLite('slave', addrW, dataW);
  const cmdDesc = makeCmdDesc(addrW);

  const sources: Record<string, SourceFile> = {
    'soc/soc_top.sv': {
      path: 'soc/soc_top.sv',
      language: 'systemverilog',
      content: `// ANF SoC Subsystem — 3-Level Nested Hierarchy Demo
module soc_top #(
  parameter int ADDR_W = ${addrW},
  parameter int DATA_W = ${dataW}
) (
  input  logic       clk,
  input  logic       rst_n,
  axi_lite_if.slave  host_cfg_if,
  output logic       irq_o,
  inout  logic [3:0] jtag_pad_io
);
  cmd_desc_t   cmd_bus;
  logic        cmd_ack;
  logic        mem_req_valid;
  logic [63:0] mem_rsp_data;

  ctrl_cluster #(.ADDR_W(ADDR_W)) u_ctrl_cluster (.*);
  compute_tile #(.ADDR_W(ADDR_W), .DATA_W(DATA_W)) u_compute_tile (.*);
  mem_subsys   #(.ADDR_W(ADDR_W), .DATA_W(DATA_W)) u_mem_subsys (.*);
endmodule : soc_top

module ctrl_cluster #(parameter int ADDR_W = ${addrW}) ();
endmodule : ctrl_cluster

module compute_tile #(parameter int ADDR_W = ${addrW}, parameter int DATA_W = ${dataW}) ();
endmodule : compute_tile

module mem_subsys #(parameter int ADDR_W = ${addrW}, parameter int DATA_W = ${dataW}) ();
endmodule : mem_subsys
`,
    },
    'soc/compute_blocks.sv': {
      path: 'soc/compute_blocks.sv',
      language: 'systemverilog',
      content: `// Compute Tile Sub-blocks
module cmd_dispatcher #(parameter int ADDR_W = ${addrW}) (
  input  logic      clk,
  input  logic      rst_n,
  input  cmd_desc_t cmd_i,
  output logic      ack_o
);
endmodule : cmd_dispatcher

module vector_alu #(parameter int DATA_W = ${dataW}) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic [DATA_W-1:0] op_a,
  output logic [DATA_W-1:0] res_o
);
endmodule : vector_alu

module local_sram_ctrl #(parameter int ADDR_W = ${addrW}, parameter int DATA_W = ${dataW}) (
  input  logic             clk,
  input  logic             rst_n,
  axi_lite_if.slave        s_axi,
  output logic [DATA_W-1:0] rdata_o
);
endmodule : local_sram_ctrl
`,
    },
  };

  const root: ModuleInstance = {
    path: 'soc_top',
    name: 'soc_top',
    moduleName: 'soc_top',
    params: [
      { name: 'ADDR_W', value: addrW, defaultValue: 32, overridden: addrW !== 32, editable: true, min: 16, max: 64, step: 8 },
      { name: 'DATA_W', value: dataW, defaultValue: 64, overridden: dataW !== 64, editable: true, min: 32, max: 128, step: 32 },
    ],
    ports: [
      { name: 'clk', direction: 'input', type: scalar(), isClockOrReset: true },
      { name: 'rst_n', direction: 'input', type: scalar(), isClockOrReset: true },
      { name: 'host_cfg_if', direction: 'input', type: axiS },
      { name: 'irq_o', direction: 'output', type: scalar() },
      { name: 'jtag_pad_io', direction: 'inout', type: vec(3) },
    ],
    sourceLoc: { file: 'soc/soc_top.sv', line: 2, col: 1 },
    children: [
      {
        path: 'soc_top.u_ctrl_cluster',
        name: 'u_ctrl_cluster',
        moduleName: 'ctrl_cluster',
        params: [{ name: 'ADDR_W', value: addrW, defaultValue: 32, overridden: addrW !== 32 }],
        ports: [
          { name: 'clk', direction: 'input', type: scalar(), isClockOrReset: true },
          { name: 'rst_n', direction: 'input', type: scalar(), isClockOrReset: true },
          { name: 'host_cfg_if', direction: 'input', type: axiS },
          { name: 'cmd_ack_i', direction: 'input', type: scalar() },
          { name: 'cmd_o', direction: 'output', type: cmdDesc },
          { name: 'irq_o', direction: 'output', type: scalar() },
        ],
        sourceLoc: { file: 'soc/soc_top.sv', line: 22, col: 1 },
        children: [
          {
            path: 'soc_top.u_ctrl_cluster.u_csr',
            name: 'u_csr',
            moduleName: 'axi_csr_bank',
            params: [{ name: 'ADDR_W', value: addrW }],
            ports: [
              { name: 'clk', direction: 'input', type: scalar(), isClockOrReset: true },
              { name: 'rst_n', direction: 'input', type: scalar(), isClockOrReset: true },
              { name: 's_axi', direction: 'input', type: axiS },
              { name: 'reg_cmd_o', direction: 'output', type: cmdDesc },
              { name: 'irq_clear_i', direction: 'input', type: scalar() },
            ],
            children: [],
            sourceLoc: { file: 'soc/soc_top.sv', line: 22, col: 1 },
          },
          {
            path: 'soc_top.u_ctrl_cluster.u_sched',
            name: 'u_sched',
            moduleName: 'task_scheduler_fsm',
            params: [],
            ports: [
              { name: 'clk', direction: 'input', type: scalar(), isClockOrReset: true },
              { name: 'rst_n', direction: 'input', type: scalar(), isClockOrReset: true },
              { name: 'cmd_i', direction: 'input', type: cmdDesc },
              { name: 'ack_i', direction: 'input', type: scalar() },
              { name: 'cmd_o', direction: 'output', type: cmdDesc },
              { name: 'irq_o', direction: 'output', type: scalar() },
            ],
            children: [],
            sourceLoc: { file: 'soc/soc_top.sv', line: 22, col: 1 },
          },
        ],
      },
      {
        path: 'soc_top.u_compute_tile',
        name: 'u_compute_tile',
        moduleName: 'compute_tile',
        params: [
          { name: 'ADDR_W', value: addrW },
          { name: 'DATA_W', value: dataW },
        ],
        ports: [
          { name: 'clk', direction: 'input', type: scalar(), isClockOrReset: true },
          { name: 'rst_n', direction: 'input', type: scalar(), isClockOrReset: true },
          { name: 'cmd_i', direction: 'input', type: cmdDesc },
          { name: 'mem_rsp_i', direction: 'input', type: vec(dataW - 1) },
          { name: 'cmd_ack_o', direction: 'output', type: scalar() },
          { name: 'mem_req_o', direction: 'output', type: axiM },
        ],
        sourceLoc: { file: 'soc/soc_top.sv', line: 25, col: 1 },
        children: [
          {
            path: 'soc_top.u_compute_tile.u_disp',
            name: 'u_disp',
            moduleName: 'cmd_dispatcher',
            params: [{ name: 'ADDR_W', value: addrW }],
            ports: [
              { name: 'clk', direction: 'input', type: scalar(), isClockOrReset: true },
              { name: 'rst_n', direction: 'input', type: scalar(), isClockOrReset: true },
              { name: 'cmd_i', direction: 'input', type: cmdDesc },
              { name: 'uop_o', direction: 'output', type: vec(dataW - 1) },
              { name: 'ack_o', direction: 'output', type: scalar() },
            ],
            children: [],
            sourceLoc: { file: 'soc/compute_blocks.sv', line: 2, col: 1 },
          },
          {
            path: 'soc_top.u_compute_tile.u_alu',
            name: 'u_alu',
            moduleName: 'vector_alu',
            params: [{ name: 'DATA_W', value: dataW }],
            ports: [
              { name: 'clk', direction: 'input', type: scalar(), isClockOrReset: true },
              { name: 'rst_n', direction: 'input', type: scalar(), isClockOrReset: true },
              { name: 'op_a', direction: 'input', type: vec(dataW - 1) },
              { name: 'wb_i', direction: 'input', type: vec(dataW - 1) },
              { name: 'res_o', direction: 'output', type: vec(dataW - 1) },
            ],
            children: [],
            sourceLoc: { file: 'soc/compute_blocks.sv', line: 10, col: 1 },
          },
          {
            path: 'soc_top.u_compute_tile.u_lsu',
            name: 'u_lsu',
            moduleName: 'load_store_unit',
            params: [{ name: 'ADDR_W', value: addrW }, { name: 'DATA_W', value: dataW }],
            ports: [
              { name: 'clk', direction: 'input', type: scalar(), isClockOrReset: true },
              { name: 'rst_n', direction: 'input', type: scalar(), isClockOrReset: true },
              { name: 'res_i', direction: 'input', type: vec(dataW - 1) },
              { name: 'mem_rsp_i', direction: 'input', type: vec(dataW - 1) },
              { name: 'wb_o', direction: 'output', type: vec(dataW - 1) },
              { name: 'm_axi', direction: 'output', type: axiM },
            ],
            children: [],
            sourceLoc: { file: 'soc/compute_blocks.sv', line: 18, col: 1 },
          },
        ],
      },
      {
        path: 'soc_top.u_mem_subsys',
        name: 'u_mem_subsys',
        moduleName: 'mem_subsys',
        params: [
          { name: 'ADDR_W', value: addrW },
          { name: 'DATA_W', value: dataW },
        ],
        ports: [
          { name: 'clk', direction: 'input', type: scalar(), isClockOrReset: true },
          { name: 'rst_n', direction: 'input', type: scalar(), isClockOrReset: true },
          { name: 's_axi', direction: 'input', type: axiS },
          { name: 'rdata_o', direction: 'output', type: vec(dataW - 1) },
          { name: 'jtag_pad_io', direction: 'inout', type: vec(3) },
        ],
        sourceLoc: { file: 'soc/soc_top.sv', line: 28, col: 1 },
        children: [
          {
            path: 'soc_top.u_mem_subsys.u_sram_ctrl',
            name: 'u_sram_ctrl',
            moduleName: 'local_sram_ctrl',
            params: [{ name: 'ADDR_W', value: addrW }, { name: 'DATA_W', value: dataW }],
            ports: [
              { name: 'clk', direction: 'input', type: scalar(), isClockOrReset: true },
              { name: 'rst_n', direction: 'input', type: scalar(), isClockOrReset: true },
              { name: 's_axi', direction: 'input', type: axiS },
              { name: 'rdata_o', direction: 'output', type: vec(dataW - 1) },
            ],
            children: [],
            sourceLoc: { file: 'soc/compute_blocks.sv', line: 18, col: 1 },
          },
        ],
      },
    ],
  };

  const nets: NetDecl[] = [
    {
      path: 'soc_top.clk',
      name: 'clk',
      kind: 'signal',
      bitWidth: 1,
      isClockOrReset: true,
      endpoints: [
        { modulePath: 'soc_top', portName: 'clk', direction: 'input' },
        { modulePath: 'soc_top.u_ctrl_cluster', portName: 'clk', direction: 'input' },
        { modulePath: 'soc_top.u_compute_tile', portName: 'clk', direction: 'input' },
        { modulePath: 'soc_top.u_mem_subsys', portName: 'clk', direction: 'input' },
      ],
    },
    {
      path: 'soc_top.rst_n',
      name: 'rst_n',
      kind: 'signal',
      bitWidth: 1,
      isClockOrReset: true,
      endpoints: [
        { modulePath: 'soc_top', portName: 'rst_n', direction: 'input' },
        { modulePath: 'soc_top.u_ctrl_cluster', portName: 'rst_n', direction: 'input' },
        { modulePath: 'soc_top.u_compute_tile', portName: 'rst_n', direction: 'input' },
        { modulePath: 'soc_top.u_mem_subsys', portName: 'rst_n', direction: 'input' },
      ],
    },
    {
      path: 'soc_top.host_cfg_if',
      name: 'host_cfg_if',
      kind: 'signal',
      bitWidth: addrW * 2 + dataW * 2 + 12,
      typeName: 'axi_lite_if.slave',
      endpoints: [
        { modulePath: 'soc_top', portName: 'host_cfg_if', direction: 'input' },
        { modulePath: 'soc_top.u_ctrl_cluster', portName: 'host_cfg_if', direction: 'input' },
      ],
    },
    {
      path: 'soc_top.cmd_bus',
      name: 'cmd_bus',
      kind: 'signal',
      bitWidth: addrW + 24,
      typeName: 'cmd_desc_t',
      endpoints: [
        { modulePath: 'soc_top.u_ctrl_cluster', portName: 'cmd_o', direction: 'output' },
        { modulePath: 'soc_top.u_compute_tile', portName: 'cmd_i', direction: 'input' },
      ],
      busMembers: [
        {
          path: 'soc_top.cmd_bus.opcode',
          name: 'cmd_bus.opcode',
          kind: 'signal',
          bitWidth: 8,
          endpoints: [
            { modulePath: 'soc_top.u_ctrl_cluster', portName: 'cmd_o', fieldPath: 'opcode', direction: 'output' },
            { modulePath: 'soc_top.u_compute_tile', portName: 'cmd_i', fieldPath: 'opcode', direction: 'input' },
          ],
        },
        {
          path: 'soc_top.cmd_bus.addr',
          name: 'cmd_bus.addr',
          kind: 'signal',
          bitWidth: addrW,
          endpoints: [
            { modulePath: 'soc_top.u_ctrl_cluster', portName: 'cmd_o', fieldPath: 'addr', direction: 'output' },
            { modulePath: 'soc_top.u_compute_tile', portName: 'cmd_i', fieldPath: 'addr', direction: 'input' },
          ],
        },
        {
          path: 'soc_top.cmd_bus.flags',
          name: 'cmd_bus.flags',
          kind: 'signal',
          bitWidth: 16,
          typeName: 'cmd_flags_t',
          endpoints: [
            { modulePath: 'soc_top.u_ctrl_cluster', portName: 'cmd_o', fieldPath: 'flags', direction: 'output' },
            { modulePath: 'soc_top.u_compute_tile', portName: 'cmd_i', fieldPath: 'flags', direction: 'input' },
          ],
        },
      ],
    },
    {
      path: 'soc_top.cmd_ack',
      name: 'cmd_ack',
      kind: 'signal',
      bitWidth: 1,
      isFeedbackHint: true,
      endpoints: [
        { modulePath: 'soc_top.u_compute_tile', portName: 'cmd_ack_o', direction: 'output' },
        { modulePath: 'soc_top.u_ctrl_cluster', portName: 'cmd_ack_i', direction: 'input' },
      ],
    },
    {
      path: 'soc_top.mem_req_if',
      name: 'mem_req_if',
      kind: 'signal',
      bitWidth: addrW * 2 + dataW * 2 + 12,
      typeName: 'axi_lite_if.master',
      endpoints: [
        { modulePath: 'soc_top.u_compute_tile', portName: 'mem_req_o', direction: 'output' },
        { modulePath: 'soc_top.u_mem_subsys', portName: 's_axi', direction: 'input' },
      ],
    },
    {
      path: 'soc_top.mem_rsp_data',
      name: 'mem_rsp_data',
      kind: 'signal',
      bitWidth: dataW,
      isFeedbackHint: true,
      endpoints: [
        { modulePath: 'soc_top.u_mem_subsys', portName: 'rdata_o', direction: 'output' },
        { modulePath: 'soc_top.u_compute_tile', portName: 'mem_rsp_i', direction: 'input' },
      ],
    },
    {
      path: 'soc_top.irq_o',
      name: 'irq_o',
      kind: 'signal',
      bitWidth: 1,
      endpoints: [
        { modulePath: 'soc_top.u_ctrl_cluster', portName: 'irq_o', direction: 'output' },
        { modulePath: 'soc_top', portName: 'irq_o', direction: 'output' },
      ],
    },
    {
      path: 'soc_top.jtag_pad_io',
      name: 'jtag_pad_io',
      kind: 'signal',
      bitWidth: 4,
      endpoints: [
        { modulePath: 'soc_top.u_mem_subsys', portName: 'jtag_pad_io', direction: 'inout' },
        { modulePath: 'soc_top', portName: 'jtag_pad_io', direction: 'inout' },
      ],
    },
    // Inner ctrl_cluster nets
    {
      path: 'soc_top.u_ctrl_cluster.reg_cmd',
      name: 'reg_cmd',
      kind: 'signal',
      bitWidth: addrW + 24,
      typeName: 'cmd_desc_t',
      endpoints: [
        { modulePath: 'soc_top.u_ctrl_cluster.u_csr', portName: 'reg_cmd_o', direction: 'output' },
        { modulePath: 'soc_top.u_ctrl_cluster.u_sched', portName: 'cmd_i', direction: 'input' },
      ],
    },
    {
      path: 'soc_top.u_ctrl_cluster.irq_fb',
      name: 'irq_fb',
      kind: 'signal',
      bitWidth: 1,
      isFeedbackHint: true,
      endpoints: [
        { modulePath: 'soc_top.u_ctrl_cluster.u_sched', portName: 'irq_o', direction: 'output' },
        { modulePath: 'soc_top.u_ctrl_cluster.u_csr', portName: 'irq_clear_i', direction: 'input' },
      ],
    },
    // Inner compute_tile nets
    {
      path: 'soc_top.u_compute_tile.uop',
      name: 'uop',
      kind: 'signal',
      bitWidth: dataW,
      endpoints: [
        { modulePath: 'soc_top.u_compute_tile.u_disp', portName: 'uop_o', direction: 'output' },
        { modulePath: 'soc_top.u_compute_tile.u_alu', portName: 'op_a', direction: 'input' },
      ],
    },
    {
      path: 'soc_top.u_compute_tile.alu_res',
      name: 'alu_res',
      kind: 'signal',
      bitWidth: dataW,
      endpoints: [
        { modulePath: 'soc_top.u_compute_tile.u_alu', portName: 'res_o', direction: 'output' },
        { modulePath: 'soc_top.u_compute_tile.u_lsu', portName: 'res_i', direction: 'input' },
      ],
    },
    {
      path: 'soc_top.u_compute_tile.wb_fb',
      name: 'wb_fb',
      kind: 'signal',
      bitWidth: dataW,
      isFeedbackHint: true,
      endpoints: [
        { modulePath: 'soc_top.u_compute_tile.u_lsu', portName: 'wb_o', direction: 'output' },
        { modulePath: 'soc_top.u_compute_tile.u_alu', portName: 'wb_i', direction: 'input' },
      ],
    },
    // Param inheritance nets
    {
      path: 'soc_top.param.ADDR_W',
      name: 'ADDR_W',
      kind: 'param',
      bitWidth: 32,
      endpoints: [
        { modulePath: 'soc_top', portName: 'ADDR_W', direction: 'param' },
        { modulePath: 'soc_top.u_ctrl_cluster', portName: 'ADDR_W', direction: 'param' },
        { modulePath: 'soc_top.u_compute_tile', portName: 'ADDR_W', direction: 'param' },
        { modulePath: 'soc_top.u_mem_subsys', portName: 'ADDR_W', direction: 'param' },
      ],
    },
    {
      path: 'soc_top.param.DATA_W',
      name: 'DATA_W',
      kind: 'param',
      bitWidth: 32,
      endpoints: [
        { modulePath: 'soc_top', portName: 'DATA_W', direction: 'param' },
        { modulePath: 'soc_top.u_compute_tile', portName: 'DATA_W', direction: 'param' },
        { modulePath: 'soc_top.u_mem_subsys', portName: 'DATA_W', direction: 'param' },
      ],
    },
  ];

  return {
    schemaVersion: '1.0',
    designName: 'ANF SoC Subsystem',
    topPath: 'soc_top',
    parameterOverrides: { ADDR_W: addrW, DATA_W: dataW },
    root,
    nets,
    sources,
    metadata: {
      generator: 'anf-elabview-demo',
      demoId: 'soc-subsystem',
      description: 'Three-level nested SoC subsystem with AXI-Lite interfaces, packed command structs, and FSM feedback loops.',
    },
  };
}
