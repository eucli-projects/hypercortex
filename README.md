# HyperCortex

Fast Window v5 本地知识工作台，用于整理笔记、附件、收藏夹索引、关系图与阅读工作流（Tauri v2 壳 + Go sidecar 架构）。

**职责边界**
- 负责：由 Go sidecar 承载笔记、多面内容、版本快照、附件、收藏夹索引及外部访问 RPC 服务；桌面界面负责展示、编辑与交互流转（不改变底层存储语义）；配套提供独立 Go CLI `hyp`。
- 不负责：维护独立外部私有发布 CLI；桌面应用与独立 CLI 的打包封装、校验与发布统一由本仓 GitHub Actions 云端发布流程（基于 `eucli-projects/fast-window-release-workflows` 与 `eucli-projects/eucli-cli-release-workflows`）完成，无外部私有 CLI 依赖。

## 场景速查（先用现成工具，不另起炉灶）

- **本地看桌面效果 / 联调**：用 [dev-preview](.dev-tools/dev-preview/README.md) 一键拉起隔离桌面实例（支持自动灌数、分配 CDP 端口与静默模式），不散装起进程。
- **造知识库测试数据**：优先用 [eucli-testdata](.dev-tools/eucli-testdata/README.md) 生成空态、展示集、压力仓库或损坏样本，缺场景往生成器里补，不手拼假数据。
- **命令行读写知识库**：用独立 Go CLI [hyp-cli (`hyp`)](hyp-cli/README.md) 经外部 `/rpc` 读写笔记与附件（先读 [读写工作流与安全协作约定](backend-go/guides/04-writing.md)），不直接手改仓库底层文件。
- **改动验收**：统一走 `eucli-run.json` 动作（轻检跑本机 `verify-static` / `verify-unit` / `verify-fast`，重型真机 `verify-instances` / `verify-all` 默认经 [ci-route](.dev-tools/ci-route/README.md) 走云端 CI）。

## 完整总目录

### 一、开发、配置与命令行工具（[文档总索引](docs/README.md)）

| 章节 | 干嘛的 | 什么时候翻阅 |
| --- | --- | --- |
| [开发、构建与测试](docs/development.md) | 本地启动、Go sidecar / Tauri / CLI 构建、全量原子与封装验收清单、云端 CI 协作流 | 初次接手、本地开发、新增面类型、跑验证或提 PR 时 |
| [命令行工具 (`hyp-cli/`)](hyp-cli/README.md) | 知识库统一读写 CLI `hyp` 的便携配置、无默认仓边界、退出码与构建 | 使用或维护 `hyp` 命令行工具时 |
| [开发配置 (`dev/`)](dev/README.md) | 本机编译产物、发版包输出目录与 ffmpeg 随迁规则 | 需要把构建/打包输出改到自定义目录时 |
| [启动配置 (`launch/`)](launch/README.md) | 同机多实例隔离标识、数据目录与开发服务器端口配置 | 本机多分支或同时运行多份实例时 |

### 二、平台内嵌知识库指南（随应用同版本编入）

| 指南原文 | 干嘛的 | 什么时候翻阅 |
| --- | --- | --- |
| [平台概览与核心概念](backend-go/guides/01-overview.md) | 本地优先架构、仓库存储语义与桌面/外部 `/rpc` 服务概览 | 初次理解 HyperCortex 领域模型与存储边界时 |
| [占位符与内容语法规范](backend-go/guides/02-syntax.md) | `[[note_id=...]]` 笔记互引、附件嵌入占位符、Mermaid 与数学公式扩展 | 编写或解析笔记正文引用与富文本语法时 |
| [多面结构与各面写作规范](backend-go/guides/03-faces.md) | 笔记多面（Face）同类型唯一约束、`faceOrder` 与各类面写作约定 | 设计、读写或新增笔记面类型时 |
| [读写工作流与安全协作约定](backend-go/guides/04-writing.md) | 无默认仓显式寻址、优先 `--note-id`、并发防覆盖与安全读写流程 | 通过 `hyp` CLI 或 `/rpc` 批量读写知识库时 |

### 三、本地预览、造数与共享底座（[开发工具区](.dev-tools/README.md)）

| 工具 | 干嘛的 | 什么时候翻阅 |
| --- | --- | --- |
| [dev-preview](.dev-tools/dev-preview/README.md) | 本地隔离桌面预览启动器：自动灌数、分配 CDP 端口、支持静默启动与退出回收 | 一键拉起本地隔离桌面预览或联调时 |
| [eucli-testdata](.dev-tools/eucli-testdata/README.md) | 知识库测试数据生成器：空态、多面展示集、压力仓库、定向注入与损坏/旧版样本 | 需要铺设可复现知识库测试数据时 |
| [common (`localinst`)](.dev-tools/common/README.md) | 零依赖仓内自隔离与原生 CDP 共享底座（端口、哨兵主目录、工作区守卫与进程回收） | 维护或新增隔离验证与界面自动化原子时 |
| [ci-route](.dev-tools/ci-route/README.md) | 重型验证默认云端 CI 路由器（自动接管/触发云端，保留 `*-local` 本机兜底） | 理解或排查 `verify-all` / `verify-instances` 路由行为时 |

### 四、自动化验证工具（[通用验证原子](.dev-tools/general-verification-tools/README.md)）

| 验证原子 | 干嘛的 | 覆盖边界 |
| --- | --- | --- |
| [verify-static-lint](.dev-tools/general-verification-tools/verify-static-lint/README.md) | 三语言统一静态检查 | `tsc` / ESLint、双 Go 模块 `golangci-lint`、Rust `clippy` 与 `--rust-test` |
| [verify-secret-scan](.dev-tools/general-verification-tools/verify-secret-scan/README.md) | 静态密钥扫描 | 工作区、暂存区与全量历史 `gitleaks` 扫描 |
| [verify-doc-check](.dev-tools/general-verification-tools/verify-doc-check/README.md) | 静态文档体检 | 死链、野文档、根目录一跳直达硬门禁与锚点 `edm` 体检 |
| [verify-isolation](.dev-tools/general-verification-tools/verify-isolation/README.md) | 完整自隔离自检器（真机） | 同机双侧车与双桌面并发隔离、目录锁、端口冲突与参数优先级 |
| [verify-testdata](.dev-tools/general-verification-tools/verify-testdata/README.md) | 造数器真机端到端验收（真机） | 真实 Go 侧车 WebSocket RPC 核验、异常样本反证与安全回收 |
| [verify-ui-light](.dev-tools/general-verification-tools/verify-ui-light/README.md) | 轻量快检档界面自动化验收（真机） | 隔离 Vite + 真实侧车 + 无头浏览器原生 CDP 仓库创建与持久化回环 |
| [verify-ui-property](.dev-tools/general-verification-tools/verify-ui-property/README.md) | 界面级随机属性探索（真机） | 确定性 Mulberry32 序列驱动无头浏览器多步交互与硬不变量校验 |
| [verify-external-sync](.dev-tools/general-verification-tools/verify-external-sync/README.md) | 外部 CLI 同步防误冲突验收（真机） | 真实侧车 + `hyp` CLI + 无头浏览器 CDP 验证就地刷新与真实冲突解决 |
| [verify-desktop-silent](.dev-tools/general-verification-tools/verify-desktop-silent/README.md) | 完整静默实机档桌面验收（真机） | 真实 Tauri 桌面程序 + WebView2 CDP + 静默窗口与进程树清零 |

## 发布（Release）

- **桌面应用（默认云端发布）**：
  - 预演：`gh workflow run release-app.yml -f dry_run=true`
  - 正式：`gh workflow run release-app.yml`（如需覆盖同版本产物可追加 `-f force=true`）
  - 产物发布至本仓 GitHub Releases，并自动更新 `eucli-projects/fast-window-plugins-download` 的 `catalog.json`。
- **独立 CLI（默认云端发布）**：
  - 预演：`gh workflow run release-cli.yml -f dry_run=true`
  - 正式：`gh workflow run release-cli.yml`（如需覆盖同版本产物可追加 `-f force=true`）
  - 产物发布至本仓 GitHub Releases，并自动更新 `eucli-projects/eucli-cli-release` 的 `catalog.json`。
- **凭据说明**：本仓为组织公开仓，云端发布工作流自动继承组织级 `INDEX_REPO_TOKEN`。
- **可选本地发布**：仅在明确要求本地执行时，使用同一套零依赖领域发布引擎（桌面应用：`node <fast-window-release-workflows>/bin/fw-release.mjs app ...`；独立 CLI：`node <eucli-cli-release-workflows>/bin/cli-release.mjs ...`），不使用已退役的旧版外部发布 CLI。

<!-- edm-dep: eucli-run.json @ 5f8b6b52587d -->
