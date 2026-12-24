# ANF-ElabView

[English](README.md) · **简体中文**

面向 **SystemVerilog / Verilog** 的交互式、Elaboration 感知 RTL 可视化工作台——专为**架构理解、代码走读与设计评审**打造。

隶属于 **Argus Neural Fabric** 生态 · 基于 **Apache-2.0** 协议开源。

---

## 为什么做 ANF-ElabView？

| 现有工具痛点 | ANF-ElabView 的解决思路 |
| --- | --- |
| Vivado Schematic / BD 笨重卡顿，自动布局不可控 | 高性能 **Canvas 2D** 视口 + 确定性**约束型列式布局** + **2D 规整阵列识别**（8×8 脉动阵列直接渲染为规整 **8 列 × 8 行矩阵**，而不是 15 列菱形） |
| Yosys / Netlistsvg 偏门级网表，丢失 RTL 架构意图 | 基于 **Slang (`pyslang`)** 的 **Elaborated Design IR v1.0**：完整保留参数化 `generate` 层级、`typedef struct packed`、`interface` / `modport` 与厂商原语黑盒（`[PRIM]`） |
| `clk` / `rst` 高扇出连线把数据通路淹没成毛线团 | **虚拟端子**悬停联动高亮、四侧按侧 **展开/箭头/隐藏**、**自定义虚拟层级**、**嵌套自定义总线**、**规则引擎** 与 **信号线集** |
| RTL 小改后手动调整的视图全部作废 | **路径锚定快照**（零像素坐标），严格锚定 RTL 层级路径，重解析后自动恢复匹配状态 |

> **严格只读承诺**：ANF-ElabView 对你的 RTL 源码目录永远是**严格只读**的，绝不修改、创建或残留任何文件。

---

## 核心特性

- **Elaborated Design IR v1.0 与 `pyslang` 桥接**
  - 前后端彻底解耦，通过标准 JSON IR 通信。
  - 可选 Python + `pyslang` 后端支持：直接加载目录（自动 `pkg/` → `if/` → RTL 排序）、标准 `.f` filelist（`+incdir+`、`+define+`、`-D`、`-f`）、参数覆写（`-P`）、连续赋值 `assign` 等价穿透、`interface`/`modport` 方向识别、复合 `busMembers` 自动拆线、参数继承连线与未解析厂商原语黑盒（`[PRIM]`，无需 Vivado/Unisim 库）。
- **瑞士网格 / 现代 EDA 工作台界面**
  - 平整锐利的 1px 工程图纸视觉（无渐变 / 无霓虹发光 / 无玻璃拟态 / 无扩散阴影），内置**三套主题**：**深色工程**、**VS Code 中性灰**、**浅色图纸**。
  - 经典顶部下拉菜单栏（`文件 | 编辑 | 视图 | 设计 | 帮助`）、可隐藏紧凑快捷栏、底部 22px 工程状态栏（100% 纯净画布），以及**可独立隐藏、可拖拽调宽/调高**的左（层级树）、右（检查器）、下（源码）边栏。
- **约束型布局与高频交互**
  - 父子折叠状态完全独立记忆；展开超过 40 个子模块时弹出性能警告。
  - 受控单选列内/跨列拖拽，**2D 块状保持多列拖拽**（`Ctrl+单击`），以及**矩形框选多选**（`Shift+拖拽` 或快捷栏“框选”工具）。
  - 大型真实设计（>30 实例）智能首屏折叠：默认展开顶层、折叠 `depth >= 1` 子系统并自动端子化 `clk`/`rst`。
- **语义抽象与视觉降噪**
  - 四侧端口规范：左 `input`、右 `output`、顶边紧凑 `param` 徽章（可按需开启物理参数连线）、底 `inout`。
  - **虚拟端子**、复合 `interface`/`struct packed` Bus 逐级展开、**自定义虚拟层级**（支持重命名与改色）、**嵌套自定义总线**（支持 Bus-in-Bus 与环检测，画布双击即可展折）、**规则引擎** 与 **信号线集**。
  - **选择与高亮严格解耦**；多对象右键菜单**严格计算操作交集**。
- **社区化可拓展 i18n 语言库（`src/i18n/`）**
  - 无框架依赖的纯 JSON 注册表，内置 **English (`en`)** 与 **简体中文 (`zh-CN`)**，缺键自动回退英文。贡献指南见 [docs/i18n.md](docs/i18n.md)。
- **双模源码跳转**
  - 内置只读 SystemVerilog 源码抽屉（高亮定位行号）+ 可配置 `vscode://file/...` 一键唤起本地 IDE。

---

## 快速上手（3 种运行方式）

### 方式 A — 预编译便携可执行程序（推荐，零环境依赖）

从 Releases 下载 `anf-elabview-windows-x64.exe`（Windows）或 `anf-elabview-linux-x64`（Linux）（暂不提供 macOS 预编译包，macOS 用户可使用方式 B 离线 HTML 或方式 C 从源码运行），或自行按 [docs/release.md](docs/release.md) 构建。单文件已内置 Web 前端、FastAPI 与原生 `pyslang` 编译器——**无需安装 Node.js、Python 或 Conda**。

```bash
# 直接打开内置演示设计
./anf-elabview

# 直接只读加载真实 SystemVerilog/Verilog 目录
./anf-elabview --top anf_npu_top path/to/rtl

# 使用 .f 文件列表、预处理宏 (-D)、头文件路径 (-I) 与参数覆写 (-P)
./anf-elabview --top my_top design.f -D SYNTHESIS=1 -I path/to/inc -P ROWS=4 -P COLS=4

# Linux 无头 EDA 服务器模式（本地浏览器访问 http://<服务器IP>:8765）
./anf-elabview --no-browser --host 0.0.0.0 --port 8765 --top my_top path/to/rtl
```

### 方式 B — 单文件离线 HTML 查看器

下载 `ANF-ElabView-Viewer.html`（或运行 `npm run build:singlefile`），双击即可用浏览器离线打开，零后端依赖。非常适合搭配导出的 `.design-ir.json` 与 `.elabview-snapshot.json` 在评审会上直接分享。

### 方式 C — 从源码运行（开发调试）

**环境要求**：Node.js 20+（如需本地解析真实 SV/V，另需 Python 3.11+）。

```bash
# 1. 启动前端开发服务器
npm install
npm run dev
# -> 浏览器打开 http://localhost:5173

# 2. （可选）另开终端启动 pyslang 解析桥接服务
pip install -r bridge/requirements.txt
uvicorn bridge.server:app --host 127.0.0.1 --port 8765
```

---

## 上手教程 1：体验内置参数化 8×8 脉动阵列

1. 打开 ANF-ElabView，默认加载 **8×8 Systolic Array**（`anf_systolic_top`）。
   - `top.u_array` 自动识别 2D 网格坐标，呈规整的 **8 列 × 8 行矩阵**。
   - `clk` 与 `rst_n` 默认已端子化，主数据通路一目了然。
2. **体验参数动态重综合**：
   - 取消选中后，在右侧 **属性 → 顶层参数覆写** 中将 `ROWS`、`COLS` 改为 `4`，点击 **应用并重新 Elaborate**。
   - 你之前的折展状态、别名、自定义颜色、虚拟端子与展开的 Bus 都会自动保留。
3. **展开复合 `struct` / `interface` Bus 端口**：
   - 选中 `u_input_loader`，点击 `act_pkt_o`（`pe_act_pkt_t`）或 `s_axis`（`axis_if.slave`）旁的 `+` 号，总线立即拆分为字段子引脚与子连线；继续点击 `meta` 旁的 `+` 可逐级展开嵌套结构体。
4. **使用规则引擎**：
   - 切换到右侧 **抽象层** 页签，点击 **加载示例规则**：
     - `col0_pes = *gen_col[0]*` 自动为第 0 列生成虚线**虚拟层级框**。
     - `row0_act_bus = top.u_array.act_r0_*` 自动聚合第 0 行激活连线为**自定义总线**（在画布上**双击**任意打包总线即可切换展开/折叠）。
5. **跳转到源码**：
   - 选中任意模块点击检查器右上角 **源码**（或右键 → **跳转到源码**），底部源码抽屉会自动滚动并高亮对应声明行。在概览中填入 **工作区根目录** 即可点击 **在 VS Code 中打开**。
6. **保存与恢复视图快照**：
   - 通过 **文件 → 导出视图快照** 保存单文件 `.elabview-snapshot.json`。即使修改参数或小幅改动 RTL，通过 **文件 → 导入视图快照** 仍可最大程度恢复你的视图配置，并安全跳过失效路径。

---

## 上手教程 2：编译与可视化你自己的纯 SV / V 工程

ANF-ElabView 对你的源码目录始终保持**严格只读**。

### 方法 1 — 命令行 / 便携可执行程序直接加载

```bash
# 直接传入源码目录（自动按 pkg/ -> if/ -> RTL 顺序编译）
./anf-elabview --top my_top /path/to/rtl

# 或离线导出 Design IR JSON，供 ANF-ElabView-Viewer.html 打开
python -m bridge.elaborator /path/to/rtl --top my_top -o my_top.design-ir.json
```

### 方法 2 — 使用标准 `.f` Filelist

支持 `+incdir+`、`+define+`、`-D`、嵌套 `-f` 以及 `//` / `#` 注释：

```text
// design.f
+incdir+./include
+define+SYNTHESIS=1
./pkg/my_pkg.sv
./if/my_bus_if.sv
./rtl/my_sub.sv
./rtl/my_top.sv
```

```bash
./anf-elabview --top my_top design.f
```

### 方法 3 — 在 Web UI 中通过 `SV 桥接` 在线解析

1. 启动桥接服务（`uvicorn bridge.server:app --host 127.0.0.1 --port 8765`，或直接运行 `anf-elabview`）。
2. 点击快捷栏 **SV 桥接**（或 **文件 → SV 解析桥接…**）。
3. 点击 **检测连接**，确认显示 `已连接：pyslang <版本号>`。
4. 选择 **目录 / Filelist / SV 文件**（或 **粘贴 SV 代码**），填写 **顶层模块名**、可选 **预处理宏定义（`-D`，JSON）** 与 **参数覆写（JSON）**，点击 **通过 Slang 解析**。

### 厂商原语黑盒与大型工程适配

- 遇到未定义的厂商原语（如 `xpm_memory_sdpram`、`xpm_memory_tdpram`、`DSP48E2`、`URAM288`、`RAMB18E2`），解析器会自动将其渲染为**虚线琥珀边框黑盒节点**（标记 `[PRIM] <模块名>`）并保留已连接端口，**无需安装 Vivado 或 Unisim 库**。
- 超过 **30 个模块实例** 的外部工程首次加载时，默认只展开顶层（`depth >= 1` 默认折叠）并自动端子化 `clk`/`rst`，确保复杂 NPU/SoC 首屏清晰流畅。

---

## 常用快捷键

| 快捷键 | 功能 |
| --- | --- |
| `F` | 适应画布显示完整设计 |
| `+` / `-` / `0` | 放大 / 缩小 / 缩放到 100% |
| `Space + 拖拽` | 临时平移画布 |
| `Shift + 拖拽` | 矩形框选模块或连线 |
| `Ctrl + 单击` | 累加多选（模块 / 连线 / 端子） |
| `Ctrl + 拖拽` | 多选受控拖拽（跨列时保持 2D 相对行列偏移） |
| `双击` | 折叠/展开容器模块或打包的自定义总线 |
| `Ctrl + B` | 显隐左侧 **层级树** |
| `Ctrl + I` | 显隐右侧 **检查器** |
| `Ctrl + J` | 显隐底部 **源码栏** |
| `Ctrl + \` | 切换专注模式（仅画布） |
| `Esc` | 关闭菜单/弹窗，或依次清除高亮与选中 |

---

## 开发命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 启动 Vite 开发服务器（`http://localhost:5173`） |
| `npm run typecheck` | TypeScript 严格类型检查（`tsc --noEmit`） |
| `npm run test` | 运行 Vitest 单元测试 |
| `npm run build` | 类型检查并构建生产包到 `dist/` |
| `npm run build:singlefile` | 构建单文件离线评审包 `dist-singlefile/index.html` |
| `pytest bridge/test_elaborator.py -v` | 运行 `pyslang` 桥接与只读不变性测试 |
| `python release/build_portable.py` | 构建便携可执行程序 + 离线 HTML 到 `release-dist/` |

---

## 项目结构

```text
src/
  ir/          Elaborated Design IR v1.0 类型定义、校验器、索引与桥接客户端
  demos/       参数化 8×8 脉动阵列与 SoC 子系统内置演示
  layout/      端口/Bus 展开器、约束型列式布局求解器、正交布线器
  state/       路径锚定 ViewState、规则引擎、菜单交集与状态管理
  canvas/      HiDPI Canvas 2D 渲染器、相机变换、命中测试与框选/块拖拽
  components/  菜单栏、快捷栏、状态栏、层级树、检查器、源码抽屉与弹窗
  i18n/        无框架依赖语言注册表 + 纯 JSON 语言包（en, zh-CN）
bridge/
  elaborator.py  只读 pyslang 解析器（目录/.f/-D/黑盒原语/modport/assign/参数线）
  server.py      FastAPI 桥接服务 + 静态前端托管
  launcher.py    便携命令行入口（anf-elabview）
release/
  build_portable.py  跨平台 PyInstaller + 单文件 HTML 构建脚本
docs/
  ir-schema.md   Elaborated Design IR v1.0 与快照规范
  bridge.md      pyslang 解析桥接指南与 API 文档
  i18n.md        社区多语言贡献指南
  release.md     预编译打包与 GitHub Actions 发版指南
```

## 延伸文档

- [docs/ir-schema.md](docs/ir-schema.md) — Elaborated Design IR v1.0 与快照格式
- [docs/bridge.md](docs/bridge.md) — `pyslang` SystemVerilog 解析桥接
- [docs/i18n.md](docs/i18n.md) — 社区语言包贡献指南
- [docs/release.md](docs/release.md) — 便携可执行程序与单文件 HTML 构建指南

## 开源协议

Apache License 2.0 — 详见 [LICENSE](LICENSE)。
