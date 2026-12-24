// ANF-ElabView Real SystemVerilog Bridge Example
typedef struct packed {
  logic [15:0] data;
  logic        valid;
} act_pkt_t;

interface axis_lite_if #(parameter int DATA_W = 16) (input logic clk);
  logic [DATA_W-1:0] tdata;
  logic              tvalid;
  logic              tready;
  modport master (output tdata, tvalid, input tready);
  modport slave  (input  tdata, tvalid, output tready);
endinterface

module tiny_pe #(parameter int DATA_W = 16) (
  input  logic     clk,
  input  logic     rst_n,
  input  act_pkt_t act_in,
  output act_pkt_t act_out
);
  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) act_out <= '0;
    else        act_out <= act_in;
  end
endmodule

module tiny_systolic_top #(
  parameter int ROWS   = 2,
  parameter int COLS   = 3,
  parameter int DATA_W = 16
) (
  input  logic       clk,
  input  logic       rst_n,
  axis_lite_if.slave s_axis,
  output act_pkt_t   out_pkt
);
  act_pkt_t grid [ROWS][COLS+1];

  genvar r, c;
  generate
    for (r = 0; r < ROWS; r++) begin : gen_row
      for (c = 0; c < COLS; c++) begin : gen_col
        tiny_pe #(.DATA_W(DATA_W)) u_pe (
          .clk    (clk),
          .rst_n  (rst_n),
          .act_in (grid[r][c]),
          .act_out(grid[r][c+1])
        );
      end
    end
  endgenerate

  assign out_pkt = grid[0][COLS];
endmodule
