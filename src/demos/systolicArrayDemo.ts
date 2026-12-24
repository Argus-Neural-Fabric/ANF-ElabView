import type {
  DesignIR,
  ModuleInstance,
  NetDecl,
  PortDecl,
  PortTypeRef,
  SourceFile,
} from '../ir/types';

function vec(msb: number, lsb = 0, typeName = 'logic'): PortTypeRef {
  return { kind: 'vector', typeName, msb, lsb, width: msb - lsb + 1 };
}

function scalar(typeName = 'logic'): PortTypeRef {
  return { kind: 'scalar', typeName, width: 1 };
}

function makeAxisIf(modport: 'master' | 'slave', dataW: number): PortTypeRef {
  const isMaster = modport === 'master';
  return {
    kind: 'interface',
    interfaceName: 'axis_if',
    modport,
    width: dataW + 4,
    fields: [
      { name: 'tdata', direction: isMaster ? 'output' : 'input', type: vec(dataW - 1) },
      { name: 'tvalid', direction: isMaster ? 'output' : 'input', type: scalar() },
      { name: 'tready', direction: isMaster ? 'input' : 'output', type: scalar() },
      { name: 'tlast', direction: isMaster ? 'output' : 'input', type: scalar() },
      { name: 'tuser', direction: isMaster ? 'output' : 'input', type: scalar() },
    ],
  };
}

function makeActPktStruct(dataW: number): PortTypeRef {
  return {
    kind: 'struct',
    typeName: 'pe_act_pkt_t',
    packed: true,
    width: dataW + 10,
    fields: [
      { name: 'data', type: vec(dataW - 1) },
      {
        name: 'meta',
        type: {
          kind: 'struct',
          typeName: 'pkt_meta_t',
          packed: true,
          width: 10,
          fields: [
            { name: 'tag', type: vec(7) },
            { name: 'valid', type: scalar() },
            { name: 'last', type: scalar() },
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

function buildSources(rows: number, cols: number, dataW: number, accW: number): Record<string, SourceFile> {
  return {
    'rtl/anf_pkg.sv': {
      path: 'rtl/anf_pkg.sv',
      language: 'systemverilog',
      content: `// ANF-ElabView Demo Package — Packed Struct Hierarchy
package anf_pkg;
  parameter int DATA_W = ${dataW};
  parameter int ACC_W  = ${accW};

  typedef struct packed {
    logic [7:0] tag;
    logic       valid;
    logic       last;
  } pkt_meta_t;

  typedef struct packed {
    logic [DATA_W-1:0] data;
    pkt_meta_t         meta;
  } pe_act_pkt_t;
endpackage : anf_pkg
`,
    },
    'rtl/axis_if.sv': {
      path: 'rtl/axis_if.sv',
      language: 'systemverilog',
      content: `// AXI4-Stream Lightweight Interface with Modports
interface axis_if #(
  parameter int DATA_W = ${dataW}
) (
  input logic clk,
  input logic rst_n
);
  logic [DATA_W-1:0] tdata;
  logic              tvalid;
  logic              tready;
  logic              tlast;
  logic              tuser;

  modport master (
    output tdata, tvalid, tlast, tuser,
    input  tready
  );

  modport slave (
    input  tdata, tvalid, tlast, tuser,
    output tready
  );
endinterface : axis_if
`,
    },
    'rtl/systolic_pe.sv': {
      path: 'rtl/systolic_pe.sv',
      language: 'systemverilog',
      content: `// Single Multiply-Accumulate Processing Element (PE)
module systolic_pe
  import anf_pkg::*;
#(
  parameter int DATA_W = ${dataW},
  parameter int ACC_W  = ${accW},
  parameter int ROW_ID = 0,
  parameter int COL_ID = 0
) (
  input  logic             clk,
  input  logic             rst_n,
  input  logic             en,
  input  pe_act_pkt_t      act_in,
  input  logic [DATA_W-1:0] w_in,
  input  logic [ACC_W-1:0] psum_in,
  output pe_act_pkt_t      act_out,
  output logic [ACC_W-1:0] psum_out
);
  logic [ACC_W-1:0] mac_r;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      act_out  <= '0;
      psum_out <= '0;
      mac_r    <= '0;
    end else if (en) begin
      act_out  <= act_in;
      mac_r    <= psum_in + (act_in.data * w_in);
      psum_out <= mac_r;
    end
  end
endmodule : systolic_pe
`,
    },
    'rtl/systolic_array_2d.sv': {
      path: 'rtl/systolic_array_2d.sv',
      language: 'systemverilog',
      content: `// Parameterized 2D Systolic Array (${rows} x ${cols})
module systolic_array_2d
  import anf_pkg::*;
#(
  parameter int ROWS   = ${rows},
  parameter int COLS   = ${cols},
  parameter int DATA_W = ${dataW},
  parameter int ACC_W  = ${accW}
) (
  input  logic                        clk,
  input  logic                        rst_n,
  input  logic                        array_en,
  input  pe_act_pkt_t                 row_act_in,
  input  logic [COLS*DATA_W-1:0]      w_col_bus,
  output logic                        bp_stall,
  output logic [COLS*ACC_W-1:0]       col_psum_out
);
  pe_act_pkt_t      act_grid  [ROWS][COLS+1];
  logic [ACC_W-1:0] psum_grid [ROWS+1][COLS];

  genvar r, c;
  generate
    for (r = 0; r < ROWS; r++) begin : gen_row
      for (c = 0; c < COLS; c++) begin : gen_col
        systolic_pe #(
          .DATA_W(DATA_W),
          .ACC_W (ACC_W),
          .ROW_ID(r),
          .COL_ID(c)
        ) u_pe (
          .clk     (clk),
          .rst_n   (rst_n),
          .en      (array_en),
          .act_in  (act_grid[r][c]),
          .w_in    (w_col_bus[c*DATA_W +: DATA_W]),
          .psum_in (psum_grid[r][c]),
          .act_out (act_grid[r][c+1]),
          .psum_out(psum_grid[r+1][c])
        );
      end
    end
  endgenerate
endmodule : systolic_array_2d
`,
    },
    'rtl/anf_systolic_top.sv': {
      path: 'rtl/anf_systolic_top.sv',
      language: 'systemverilog',
      content: `// ANF Systolic Accelerator Top-Level
module anf_systolic_top
  import anf_pkg::*;
#(
  parameter int ROWS   = ${rows},
  parameter int COLS   = ${cols},
  parameter int DATA_W = ${dataW},
  parameter int ACC_W  = ${accW}
) (
  input  logic        clk,
  input  logic        rst_n,
  input  logic        start_i,
  axis_if.slave       s_axis_in,
  axis_if.master      m_axis_out,
  output logic        done_o,
  inout  logic [7:0]  dbg_gpio_io
);
  logic                   array_en;
  logic                   bp_stall;
  pe_act_pkt_t            act_stream;
  logic [COLS*DATA_W-1:0] w_col_bus;
  logic [COLS*ACC_W-1:0]  col_psum_out;

  axis_input_loader #(.DATA_W(DATA_W)) u_input_loader (
    .clk       (clk),
    .rst_n     (rst_n),
    .s_axis    (s_axis_in),
    .act_pkt_o (act_stream),
    .load_rdy_o(array_en)
  );

  weight_dma_ctrl #(.COLS(COLS), .DATA_W(DATA_W)) u_weight_ctrl (
    .clk      (clk),
    .rst_n    (rst_n),
    .start_i  (start_i),
    .stall_i  (bp_stall),
    .w_bus_o  (w_col_bus),
    .ctrl_en_o(array_en)
  );

  systolic_array_2d #(
    .ROWS(ROWS), .COLS(COLS), .DATA_W(DATA_W), .ACC_W(ACC_W)
  ) u_array (
    .clk         (clk),
    .rst_n       (rst_n),
    .array_en    (array_en),
    .row_act_in  (act_stream),
    .w_col_bus   (w_col_bus),
    .bp_stall    (bp_stall),
    .col_psum_out(col_psum_out)
  );

  axis_output_drain #(.COLS(COLS), .ACC_W(ACC_W)) u_output_drain (
    .clk        (clk),
    .rst_n      (rst_n),
    .psum_in    (col_psum_out),
    .m_axis     (m_axis_out),
    .done_o     (done_o),
    .dbg_gpio_io(dbg_gpio_io)
  );
endmodule : anf_systolic_top

module axis_input_loader #(parameter int DATA_W = ${dataW}) (
  input  logic        clk,
  input  logic        rst_n,
  axis_if.slave       s_axis,
  output pe_act_pkt_t act_pkt_o,
  output logic        load_rdy_o
);
endmodule : axis_input_loader

module weight_dma_ctrl #(parameter int COLS = ${cols}, parameter int DATA_W = ${dataW}) (
  input  logic                   clk,
  input  logic                   rst_n,
  input  logic                   start_i,
  input  logic                   stall_i,
  output logic [COLS*DATA_W-1:0] w_bus_o,
  output logic                   ctrl_en_o
);
endmodule : weight_dma_ctrl

module axis_output_drain #(parameter int COLS = ${cols}, parameter int ACC_W = ${accW}) (
  input  logic                  clk,
  input  logic                  rst_n,
  input  logic [COLS*ACC_W-1:0] psum_in,
  axis_if.master                m_axis,
  output logic                  done_o,
  inout  logic [7:0]            dbg_gpio_io
);
endmodule : axis_output_drain
`,
    },
  };
}

export function elaborateSystolicArray(overrides: Record<string, number | string> = {}): DesignIR {
  const rows = clampInt(overrides.ROWS, 8, 2, 12);
  const cols = clampInt(overrides.COLS, 8, 2, 12);
  const dataW = clampInt(overrides.DATA_W, 16, 4, 64);
  const accW = clampInt(overrides.ACC_W, 32, 16, 128);

  const actStruct = makeActPktStruct(dataW);
  const axisSlave = makeAxisIf('slave', dataW);
  const axisMaster = makeAxisIf('master', dataW);

  const peChildren: ModuleInstance[] = [];
  const nets: NetDecl[] = [];

  const clkNet: NetDecl = {
    path: 'top.clk',
    name: 'clk',
    kind: 'signal',
    bitWidth: 1,
    isClockOrReset: true,
    endpoints: [
      { modulePath: 'top', portName: 'clk', direction: 'input' },
      { modulePath: 'top.u_input_loader', portName: 'clk', direction: 'input' },
      { modulePath: 'top.u_weight_ctrl', portName: 'clk', direction: 'input' },
      { modulePath: 'top.u_array', portName: 'clk', direction: 'input' },
      { modulePath: 'top.u_output_drain', portName: 'clk', direction: 'input' },
    ],
  };

  const rstNet: NetDecl = {
    path: 'top.rst_n',
    name: 'rst_n',
    kind: 'signal',
    bitWidth: 1,
    isClockOrReset: true,
    endpoints: [
      { modulePath: 'top', portName: 'rst_n', direction: 'input' },
      { modulePath: 'top.u_input_loader', portName: 'rst_n', direction: 'input' },
      { modulePath: 'top.u_weight_ctrl', portName: 'rst_n', direction: 'input' },
      { modulePath: 'top.u_array', portName: 'rst_n', direction: 'input' },
      { modulePath: 'top.u_output_drain', portName: 'rst_n', direction: 'input' },
    ],
  };

  const arrClkNet: NetDecl = {
    path: 'top.u_array.clk',
    name: 'clk',
    kind: 'signal',
    bitWidth: 1,
    isClockOrReset: true,
    endpoints: [{ modulePath: 'top.u_array', portName: 'clk', direction: 'input' }],
  };
  const arrRstNet: NetDecl = {
    path: 'top.u_array.rst_n',
    name: 'rst_n',
    kind: 'signal',
    bitWidth: 1,
    isClockOrReset: true,
    endpoints: [{ modulePath: 'top.u_array', portName: 'rst_n', direction: 'input' }],
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const pePath = `top.u_array.gen_row[${r}].gen_col[${c}].u_pe`;
      const pePorts: PortDecl[] = [
        { name: 'clk', direction: 'input', type: scalar(), isClockOrReset: true },
        { name: 'rst_n', direction: 'input', type: scalar(), isClockOrReset: true },
        { name: 'en', direction: 'input', type: scalar() },
        { name: 'act_in', direction: 'input', type: actStruct },
        { name: 'w_in', direction: 'input', type: vec(dataW - 1) },
        { name: 'psum_in', direction: 'input', type: vec(accW - 1) },
        { name: 'act_out', direction: 'output', type: actStruct },
        { name: 'psum_out', direction: 'output', type: vec(accW - 1) },
      ];

      peChildren.push({
        path: pePath,
        name: `u_pe[${r}][${c}]`,
        moduleName: 'systolic_pe',
        arrayCoords: { group: 'pe_grid', row: r, col: c },
        params: [
          { name: 'DATA_W', value: dataW, defaultValue: 16, overridden: dataW !== 16 },
          { name: 'ACC_W', value: accW, defaultValue: 32, overridden: accW !== 32 },
          { name: 'ROW_ID', value: r, defaultValue: 0, overridden: r !== 0 },
          { name: 'COL_ID', value: c, defaultValue: 0, overridden: c !== 0 },
        ],
        ports: pePorts,
        children: [],
        sourceLoc: { file: 'rtl/systolic_pe.sv', line: 2, col: 1 },
      });

      arrClkNet.endpoints.push({ modulePath: pePath, portName: 'clk', direction: 'input' });
      arrRstNet.endpoints.push({ modulePath: pePath, portName: 'rst_n', direction: 'input' });

      // Horizontal activation flow: PE[r][c].act_out -> PE[r][c+1].act_in
      if (c < cols - 1) {
        const nextPe = `top.u_array.gen_row[${r}].gen_col[${c + 1}].u_pe`;
        nets.push({
          path: `top.u_array.act_r${r}_c${c}`,
          name: `act_${r}_${c}`,
          kind: 'signal',
          bitWidth: dataW + 10,
          typeName: 'pe_act_pkt_t',
          endpoints: [
            { modulePath: pePath, portName: 'act_out', direction: 'output' },
            { modulePath: nextPe, portName: 'act_in', direction: 'input' },
          ],
          busMembers: [
            {
              path: `top.u_array.act_r${r}_c${c}.data`,
              name: `act_${r}_${c}.data`,
              kind: 'signal',
              bitWidth: dataW,
              endpoints: [
                { modulePath: pePath, portName: 'act_out', fieldPath: 'data', direction: 'output' },
                { modulePath: nextPe, portName: 'act_in', fieldPath: 'data', direction: 'input' },
              ],
            },
            {
              path: `top.u_array.act_r${r}_c${c}.meta`,
              name: `act_${r}_${c}.meta`,
              kind: 'signal',
              bitWidth: 10,
              typeName: 'pkt_meta_t',
              endpoints: [
                { modulePath: pePath, portName: 'act_out', fieldPath: 'meta', direction: 'output' },
                { modulePath: nextPe, portName: 'act_in', fieldPath: 'meta', direction: 'input' },
              ],
            },
          ],
        });
      }

      // Vertical partial-sum flow: PE[r][c].psum_out -> PE[r+1][c].psum_in
      if (r < rows - 1) {
        const belowPe = `top.u_array.gen_row[${r + 1}].gen_col[${c}].u_pe`;
        nets.push({
          path: `top.u_array.psum_r${r}_c${c}`,
          name: `psum_${r}_${c}`,
          kind: 'signal',
          bitWidth: accW,
          endpoints: [
            { modulePath: pePath, portName: 'psum_out', direction: 'output' },
            { modulePath: belowPe, portName: 'psum_in', direction: 'input' },
          ],
        });
      }
    }
  }

  // Feed left boundary row_act_in -> PE[r][0].act_in
  for (let r = 0; r < rows; r++) {
    nets.push({
      path: `top.u_array.row_act_in_${r}`,
      name: `row_act_in[${r}]`,
      kind: 'signal',
      bitWidth: dataW + 10,
      typeName: 'pe_act_pkt_t',
      endpoints: [
        { modulePath: 'top.u_array', portName: 'row_act_in', direction: 'input' },
        { modulePath: `top.u_array.gen_row[${r}].gen_col[0].u_pe`, portName: 'act_in', direction: 'input' },
      ],
    });
  }

  // Feed bottom boundary PE[rows-1][c].psum_out -> col_psum_out
  for (let c = 0; c < cols; c++) {
    nets.push({
      path: `top.u_array.col_psum_out_${c}`,
      name: `col_psum_out[${c}]`,
      kind: 'signal',
      bitWidth: accW,
      endpoints: [
        { modulePath: `top.u_array.gen_row[${rows - 1}].gen_col[${c}].u_pe`, portName: 'psum_out', direction: 'output' },
        { modulePath: 'top.u_array', portName: 'col_psum_out', direction: 'output' },
      ],
    });
  }

  // Top-level inter-module nets
  const topNets: NetDecl[] = [
    clkNet,
    rstNet,
    arrClkNet,
    arrRstNet,
    {
      path: 'top.s_axis_in',
      name: 's_axis_in',
      kind: 'signal',
      bitWidth: dataW + 4,
      typeName: 'axis_if.slave',
      endpoints: [
        { modulePath: 'top', portName: 's_axis_in', direction: 'input' },
        { modulePath: 'top.u_input_loader', portName: 's_axis', direction: 'input' },
      ],
      busMembers: [
        {
          path: 'top.s_axis_in.tdata',
          name: 's_axis_in.tdata',
          kind: 'signal',
          bitWidth: dataW,
          endpoints: [
            { modulePath: 'top', portName: 's_axis_in', fieldPath: 'tdata', direction: 'input' },
            { modulePath: 'top.u_input_loader', portName: 's_axis', fieldPath: 'tdata', direction: 'input' },
          ],
        },
        {
          path: 'top.s_axis_in.tvalid',
          name: 's_axis_in.tvalid',
          kind: 'signal',
          bitWidth: 1,
          endpoints: [
            { modulePath: 'top', portName: 's_axis_in', fieldPath: 'tvalid', direction: 'input' },
            { modulePath: 'top.u_input_loader', portName: 's_axis', fieldPath: 'tvalid', direction: 'input' },
          ],
        },
        {
          path: 'top.s_axis_in.tready',
          name: 's_axis_in.tready',
          kind: 'signal',
          bitWidth: 1,
          isFeedbackHint: true,
          endpoints: [
            { modulePath: 'top.u_input_loader', portName: 's_axis', fieldPath: 'tready', direction: 'output' },
            { modulePath: 'top', portName: 's_axis_in', fieldPath: 'tready', direction: 'output' },
          ],
        },
        {
          path: 'top.s_axis_in.tlast',
          name: 's_axis_in.tlast',
          kind: 'signal',
          bitWidth: 1,
          endpoints: [
            { modulePath: 'top', portName: 's_axis_in', fieldPath: 'tlast', direction: 'input' },
            { modulePath: 'top.u_input_loader', portName: 's_axis', fieldPath: 'tlast', direction: 'input' },
          ],
        },
        {
          path: 'top.s_axis_in.tuser',
          name: 's_axis_in.tuser',
          kind: 'signal',
          bitWidth: 1,
          endpoints: [
            { modulePath: 'top', portName: 's_axis_in', fieldPath: 'tuser', direction: 'input' },
            { modulePath: 'top.u_input_loader', portName: 's_axis', fieldPath: 'tuser', direction: 'input' },
          ],
        },
      ],
    },
    {
      path: 'top.start_i',
      name: 'start_i',
      kind: 'signal',
      bitWidth: 1,
      endpoints: [
        { modulePath: 'top', portName: 'start_i', direction: 'input' },
        { modulePath: 'top.u_weight_ctrl', portName: 'start_i', direction: 'input' },
      ],
    },
    {
      path: 'top.act_stream',
      name: 'act_stream',
      kind: 'signal',
      bitWidth: dataW + 10,
      typeName: 'pe_act_pkt_t',
      endpoints: [
        { modulePath: 'top.u_input_loader', portName: 'act_pkt_o', direction: 'output' },
        { modulePath: 'top.u_array', portName: 'row_act_in', direction: 'input' },
      ],
      busMembers: [
        {
          path: 'top.act_stream.data',
          name: 'act_stream.data',
          kind: 'signal',
          bitWidth: dataW,
          endpoints: [
            { modulePath: 'top.u_input_loader', portName: 'act_pkt_o', fieldPath: 'data', direction: 'output' },
            { modulePath: 'top.u_array', portName: 'row_act_in', fieldPath: 'data', direction: 'input' },
          ],
        },
        {
          path: 'top.act_stream.meta',
          name: 'act_stream.meta',
          kind: 'signal',
          bitWidth: 10,
          typeName: 'pkt_meta_t',
          endpoints: [
            { modulePath: 'top.u_input_loader', portName: 'act_pkt_o', fieldPath: 'meta', direction: 'output' },
            { modulePath: 'top.u_array', portName: 'row_act_in', fieldPath: 'meta', direction: 'input' },
          ],
        },
      ],
    },
    {
      path: 'top.w_col_bus',
      name: 'w_col_bus',
      kind: 'signal',
      bitWidth: cols * dataW,
      endpoints: [
        { modulePath: 'top.u_weight_ctrl', portName: 'w_bus_o', direction: 'output' },
        { modulePath: 'top.u_array', portName: 'w_col_bus', direction: 'input' },
      ],
    },
    {
      path: 'top.array_en',
      name: 'array_en',
      kind: 'signal',
      bitWidth: 1,
      endpoints: [
        { modulePath: 'top.u_weight_ctrl', portName: 'ctrl_en_o', direction: 'output' },
        { modulePath: 'top.u_array', portName: 'array_en', direction: 'input' },
      ],
    },
    {
      path: 'top.bp_stall',
      name: 'bp_stall',
      kind: 'signal',
      bitWidth: 1,
      isFeedbackHint: true,
      endpoints: [
        { modulePath: 'top.u_array', portName: 'bp_stall', direction: 'output' },
        { modulePath: 'top.u_weight_ctrl', portName: 'stall_i', direction: 'input' },
      ],
    },
    {
      path: 'top.col_psum_out',
      name: 'col_psum_out',
      kind: 'signal',
      bitWidth: cols * accW,
      endpoints: [
        { modulePath: 'top.u_array', portName: 'col_psum_out', direction: 'output' },
        { modulePath: 'top.u_output_drain', portName: 'psum_in', direction: 'input' },
      ],
    },
    {
      path: 'top.m_axis_out',
      name: 'm_axis_out',
      kind: 'signal',
      bitWidth: dataW + 4,
      typeName: 'axis_if.master',
      endpoints: [
        { modulePath: 'top.u_output_drain', portName: 'm_axis', direction: 'output' },
        { modulePath: 'top', portName: 'm_axis_out', direction: 'output' },
      ],
    },
    {
      path: 'top.done_o',
      name: 'done_o',
      kind: 'signal',
      bitWidth: 1,
      endpoints: [
        { modulePath: 'top.u_output_drain', portName: 'done_o', direction: 'output' },
        { modulePath: 'top', portName: 'done_o', direction: 'output' },
      ],
    },
    {
      path: 'top.dbg_gpio_io',
      name: 'dbg_gpio_io',
      kind: 'signal',
      bitWidth: 8,
      endpoints: [
        { modulePath: 'top.u_output_drain', portName: 'dbg_gpio_io', direction: 'inout' },
        { modulePath: 'top', portName: 'dbg_gpio_io', direction: 'inout' },
      ],
    },
    // Parameter inheritance nets (shown only when "Param Wiring" is enabled)
    {
      path: 'top.param.DATA_W',
      name: 'DATA_W',
      kind: 'param',
      bitWidth: 32,
      endpoints: [
        { modulePath: 'top', portName: 'DATA_W', direction: 'param' },
        { modulePath: 'top.u_input_loader', portName: 'DATA_W', direction: 'param' },
        { modulePath: 'top.u_weight_ctrl', portName: 'DATA_W', direction: 'param' },
        { modulePath: 'top.u_array', portName: 'DATA_W', direction: 'param' },
      ],
    },
    {
      path: 'top.param.ACC_W',
      name: 'ACC_W',
      kind: 'param',
      bitWidth: 32,
      endpoints: [
        { modulePath: 'top', portName: 'ACC_W', direction: 'param' },
        { modulePath: 'top.u_array', portName: 'ACC_W', direction: 'param' },
        { modulePath: 'top.u_output_drain', portName: 'ACC_W', direction: 'param' },
      ],
    },
    {
      path: 'top.param.ROWS',
      name: 'ROWS',
      kind: 'param',
      bitWidth: 32,
      endpoints: [
        { modulePath: 'top', portName: 'ROWS', direction: 'param' },
        { modulePath: 'top.u_array', portName: 'ROWS', direction: 'param' },
      ],
    },
    {
      path: 'top.param.COLS',
      name: 'COLS',
      kind: 'param',
      bitWidth: 32,
      endpoints: [
        { modulePath: 'top', portName: 'COLS', direction: 'param' },
        { modulePath: 'top.u_weight_ctrl', portName: 'COLS', direction: 'param' },
        { modulePath: 'top.u_array', portName: 'COLS', direction: 'param' },
        { modulePath: 'top.u_output_drain', portName: 'COLS', direction: 'param' },
      ],
    },
  ];

  const root: ModuleInstance = {
    path: 'top',
    name: 'top',
    moduleName: 'anf_systolic_top',
    params: [
      {
        name: 'ROWS',
        value: rows,
        defaultValue: 8,
        overridden: rows !== 8,
        editable: true,
        min: 2,
        max: 12,
        step: 1,
        description: 'Number of PE rows in the 2D systolic array',
      },
      {
        name: 'COLS',
        value: cols,
        defaultValue: 8,
        overridden: cols !== 8,
        editable: true,
        min: 2,
        max: 12,
        step: 1,
        description: 'Number of PE columns in the 2D systolic array',
      },
      {
        name: 'DATA_W',
        value: dataW,
        defaultValue: 16,
        overridden: dataW !== 16,
        editable: true,
        min: 4,
        max: 64,
        step: 4,
        description: 'Activation and weight element bitwidth',
      },
      {
        name: 'ACC_W',
        value: accW,
        defaultValue: 32,
        overridden: accW !== 32,
        editable: true,
        min: 16,
        max: 128,
        step: 8,
        description: 'Partial-sum accumulator bitwidth',
      },
    ],
    ports: [
      { name: 'clk', direction: 'input', type: scalar(), isClockOrReset: true },
      { name: 'rst_n', direction: 'input', type: scalar(), isClockOrReset: true },
      { name: 'start_i', direction: 'input', type: scalar() },
      { name: 's_axis_in', direction: 'input', type: axisSlave },
      { name: 'm_axis_out', direction: 'output', type: axisMaster },
      { name: 'done_o', direction: 'output', type: scalar() },
      { name: 'dbg_gpio_io', direction: 'inout', type: vec(7) },
    ],
    sourceLoc: { file: 'rtl/anf_systolic_top.sv', line: 2, col: 1 },
    children: [
      {
        path: 'top.u_input_loader',
        name: 'u_input_loader',
        moduleName: 'axis_input_loader',
        params: [{ name: 'DATA_W', value: dataW, defaultValue: 16, overridden: dataW !== 16 }],
        ports: [
          { name: 'clk', direction: 'input', type: scalar(), isClockOrReset: true },
          { name: 'rst_n', direction: 'input', type: scalar(), isClockOrReset: true },
          { name: 's_axis', direction: 'input', type: axisSlave },
          { name: 'act_pkt_o', direction: 'output', type: actStruct },
          { name: 'load_rdy_o', direction: 'output', type: scalar() },
        ],
        children: [],
        sourceLoc: { file: 'rtl/anf_systolic_top.sv', line: 59, col: 1 },
      },
      {
        path: 'top.u_weight_ctrl',
        name: 'u_weight_ctrl',
        moduleName: 'weight_dma_ctrl',
        params: [
          { name: 'COLS', value: cols, defaultValue: 8, overridden: cols !== 8 },
          { name: 'DATA_W', value: dataW, defaultValue: 16, overridden: dataW !== 16 },
        ],
        ports: [
          { name: 'clk', direction: 'input', type: scalar(), isClockOrReset: true },
          { name: 'rst_n', direction: 'input', type: scalar(), isClockOrReset: true },
          { name: 'start_i', direction: 'input', type: scalar() },
          { name: 'stall_i', direction: 'input', type: scalar() },
          { name: 'w_bus_o', direction: 'output', type: vec(cols * dataW - 1) },
          { name: 'ctrl_en_o', direction: 'output', type: scalar() },
        ],
        children: [],
        sourceLoc: { file: 'rtl/anf_systolic_top.sv', line: 68, col: 1 },
      },
      {
        path: 'top.u_array',
        name: 'u_array',
        moduleName: 'systolic_array_2d',
        params: [
          { name: 'ROWS', value: rows, defaultValue: 8, overridden: rows !== 8 },
          { name: 'COLS', value: cols, defaultValue: 8, overridden: cols !== 8 },
          { name: 'DATA_W', value: dataW, defaultValue: 16, overridden: dataW !== 16 },
          { name: 'ACC_W', value: accW, defaultValue: 32, overridden: accW !== 32 },
        ],
        ports: [
          { name: 'clk', direction: 'input', type: scalar(), isClockOrReset: true },
          { name: 'rst_n', direction: 'input', type: scalar(), isClockOrReset: true },
          { name: 'array_en', direction: 'input', type: scalar() },
          { name: 'row_act_in', direction: 'input', type: actStruct },
          { name: 'w_col_bus', direction: 'input', type: vec(cols * dataW - 1) },
          { name: 'bp_stall', direction: 'output', type: scalar() },
          { name: 'col_psum_out', direction: 'output', type: vec(cols * accW - 1) },
        ],
        children: peChildren,
        sourceLoc: { file: 'rtl/systolic_array_2d.sv', line: 2, col: 1 },
      },
      {
        path: 'top.u_output_drain',
        name: 'u_output_drain',
        moduleName: 'axis_output_drain',
        params: [
          { name: 'COLS', value: cols, defaultValue: 8, overridden: cols !== 8 },
          { name: 'ACC_W', value: accW, defaultValue: 32, overridden: accW !== 32 },
        ],
        ports: [
          { name: 'clk', direction: 'input', type: scalar(), isClockOrReset: true },
          { name: 'rst_n', direction: 'input', type: scalar(), isClockOrReset: true },
          { name: 'psum_in', direction: 'input', type: vec(cols * accW - 1) },
          { name: 'm_axis', direction: 'output', type: axisMaster },
          { name: 'done_o', direction: 'output', type: scalar() },
          { name: 'dbg_gpio_io', direction: 'inout', type: vec(7) },
        ],
        children: [],
        sourceLoc: { file: 'rtl/anf_systolic_top.sv', line: 78, col: 1 },
      },
    ],
  };

  return {
    schemaVersion: '1.0',
    designName: `ANF Systolic Array (${rows}×${cols})`,
    topPath: 'top',
    parameterOverrides: { ROWS: rows, COLS: cols, DATA_W: dataW, ACC_W: accW },
    root,
    nets: [...topNets, ...nets],
    sources: buildSources(rows, cols, dataW, accW),
    metadata: {
      generator: 'anf-elabview-demo',
      demoId: 'systolic-8x8',
      description: 'Parameterized 2D systolic array with AXIS interfaces, nested packed structs, backpressure feedback, and clk/rst fanout.',
    },
  };
}
