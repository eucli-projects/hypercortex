# HyperCortex

Fast Window v5 本地知识工作台，用于整理笔记、附件、收藏夹索引、关系图与阅读工作流（Tauri v2 壳 + Go sidecar 架构），开发与治理底座对齐 `eucli-repo-base` 与 `eucli-test-base`（模板版本印记以仓根 `eucli-templates.json` 为准）。

**职责边界**
- 负责：由 Go sidecar 承载笔记、多面内容、版本快照、附件、收藏夹索引及外部访问 RPC 服务；桌面界面负责展示、编辑与交互流转（不改变底层存储语义）；配套提供独立 Go CLI `hyp`。
- 不负责：维护独立外部私有发布 CLI；桌面应用与独立 CLI 的打包封装、校验与发布统一由本仓 GitHub Actions 云端发布流程（基于 `eucli-projects/fast-window-release-workflows` 与 `eucli-projects/eucli-cli-release-workflows`）完成，无外部私有 CLI 依赖。

## 场景速查（先用现成工具，不另起炉灶）

- **本地看桌面效果 / 联调**：用 [dev-preview](.dev-tools/dev-preview/README.md) 一键拉起隔离桌面实例（支持自动灌数、分配 CDP 端口与静默模式），不散装起进程。
- **造知识库测试数据**：优先用 [eucli-testdata（知识库）](.dev-tools/eucli-testdata/README.md) 生成空态、展示集、压力仓库或损坏样本，缺场景往生成器里补，不手拼假数据。
- **命令行读写知识库**：用独立 Go CLI [hyp-cli (`hyp`)](hyp-cli/README.md) 经外部 `/rpc` 读写笔记与附件（先读 [读写工作流与安全协作约定](backend-go/guides/04-writing.md)），不直接手改仓库底层文件。
- **改动验收**：统一经 [run-actions](.dev-tools/cmd/run-actions/README.md) 驱动 `eucli-run.json` 动作（轻检跑本机 `verify-static` / `verify-unit` / `verify-fast`，重型真机 `verify-instances` / `verify-all` 默认经 [ci-route](.dev-tools/cmd/ci-route/README.md) 走云端 CI 并在结束后自动归档运行日志；按需执行 `ci-logs-sync` 经 [ci-logs](.dev-tools/cmd/ci-logs/README.md) 增量补拉最近 100 次云端测试与发版日志）。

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

### 三、纯 Go 治理底座、本地预览与造数工具（[开发工具区](.dev-tools/README.md)）

| 工具 / 模块 | 干嘛的 | 什么时候翻阅 |
| --- | --- | --- |
| [共享支撑底座 (`common/`)](.dev-tools/common/README.md) | 纯标准库 Go 公共底座（`toolutil`/`localinst`/`testdatagen`/`ciroute`/`cilogs`/`actionrunner`/`preview`）与原生 CDP 支撑（`node-cdp/`） | 维护或新增隔离验证与界面自动化原子时 |
| [跨平台动作执行器 (`run-actions`)](.dev-tools/cmd/run-actions/README.md) | 读取 `eucli-run.json` 顺序或有界并行编排薄封装动作，防循环调用并透传退出码 | 本地或云端 CI 触发组合验证动作时 |
| [云端 CI 路由器 (`ci-route`)](.dev-tools/cmd/ci-route/README.md) | 重型验证默认云端 CI 路由器（自动接管/触发云端并在结束后自动归档日志，保留 `*-local` 本机兜底） | 理解或排查 `verify-all` / `verify-instances` 路由行为时 |
| [云端日志滚动档案 (`ci-logs`)](.dev-tools/cmd/ci-logs/README.md) | 增量拉取最近 100 次云端测试与发版完整日志、作业耗时与汇总索引，自适应单仓/多分支空间落点并自带局部忽略 | 定期复盘云端耗时瓶颈、偶发抖动与历史失败根因时 |
| [底座测试数据生成器 (`cmd/eucli-testdata`)](.dev-tools/cmd/eucli-testdata/README.md) | **推荐日常开发与排障使用**：纯标准库 Go 确定性测试数据生成器骨架（基底/预设/安全回收） | 核验底座造数契约或扩展 Go 侧造数主题时 |
| [知识库测试数据生成器 (`eucli-testdata`)](.dev-tools/eucli-testdata/README.md) | HyperCortex 知识库测试数据生成器：空态、多面展示集、压力仓库、定向注入与损坏/旧版样本 | 需要铺设可复现知识库测试数据时 |
| [本地隔离预览启动器 (`dev-preview`)](.dev-tools/dev-preview/README.md) | 本地隔离桌面预览启动器：自动灌数、分配 CDP 端口、支持静默启动与退出回收 | 一键拉起本地隔离桌面预览或联调时 |

### 四、基础底座验证原子（`eucli-test-base` 纯标准库 Go，版本见 `eucli-templates.json`）

| 验证原子 | 干嘛的 | 覆盖边界 |
| --- | --- | --- |
| [verify-static-lint](.dev-tools/cmd/verify-static-lint/README.md) | Go 静态门禁原子 | `.dev-tools`、`backend-go` 与 `hyp-cli` 的 `gofmt`、`go build`、`go vet`、`golangci-lint`（14 项 v2 基线 + `depguard` + `forbidigo`） |
| [verify-secret-scan](.dev-tools/cmd/verify-secret-scan/README.md) | 静态密钥扫描原子 | 工作区、暂存区与全量历史 `gitleaks` 脱敏扫描及运行时陷阱负向反证 |
| [verify-doc-check](.dev-tools/cmd/verify-doc-check/README.md) | 静态文档体检原子 | `edm` 严格模式死链、野文档、根 `README.md` 一跳硬门禁与双项负向反证 |
| [verify-ssot](.dev-tools/cmd/verify-ssot/README.md) | 单一事实源通用基线与定制引导原子 | 校验现存根清单版本一致性（拦截畸形与漂移）并输出五类单一事实源按仓核查方向 |
| [verify-lint-baseline](.dev-tools/cmd/verify-lint-baseline/README.md) | 多栈严格 Lint 配置基线与定制引导原子 | 递归校验全仓 Rust（`src-tauri/Cargo.toml`）、TypeScript（`tsconfig.json`/`eslint.config.mjs`）严格 Lint 基线（`LINT-09/10`） |
| [verify-timeout-baseline](.dev-tools/cmd/verify-timeout-baseline/README.md) | 防硬编码超时反模式基线与定制引导原子 | 全仓扫描非测试 Go 与 JS/TS（含 `.mjs`）裸写硬编码超时字面量（`AP-01`） |
| [verify-test-system](.dev-tools/cmd/verify-test-system/README.md) | 测试体系合规元自检原子 | 全量技术栈无关硬规范（导入与同级隔离 `ISO-02`、单文件行数上限 `SIZE-01`、模板印记 `TPL-01`、工作流 `CI-01/02`、`.golangci.yml`/密钥/Git/文档树与洁净度） |
| [verify-isolation](.dev-tools/cmd/verify-isolation/README.md) | 底座自隔离与进程树自检原子 | 并发隔离、目录锁与端口冲突拒绝、参数优先级、孙进程树清零与工作区零污染 |
| [verify-testdata](.dev-tools/cmd/verify-testdata/README.md) | 造数基线与端到端验收原子 | 通用基线 + 模板提示：`--static` 目录核验接入 `verify-static-readonly`，全套确定性字节指纹、`--append` 防重保旧、受保护路径守卫与 `clean` 安全回收接入 `verify-instances-local` |
| [verify-repro-build](.dev-tools/cmd/verify-repro-build/README.md) | 可复现构建验收原子 | 核验 `backend-go` 侧车与 `hyp-cli` 双独立缓存 SHA-256 逐字节一致 |
| [verify-benchmark](.dev-tools/cmd/verify-benchmark/README.md) | 性能基准与基线回归原子 | 预热 + 多轮采样中位数/P95 绝对耗时阈值与基线 JSON 回归退化双重门禁 |

### 五、按仓定制可运行占位入口（`verify-placeholders`）

下列 7 项入口由 `eucli-test-base` 承接并接入 `verify-instances-local`，默认运行打印适用条件与补全/删除指引（已覆盖的 `verify-frontend-governance`/`verify-functional` 与不适用的 `verify-extension-install` 已裁剪）：

| 占位入口 | 对应主题 | 什么时候翻阅 |
| --- | --- | --- |
| [verify-service-auth](.dev-tools/cmd/verify-service-auth/README.md) | 服务启动与鉴权访问隔离 | 落地外部 `/rpc` 与本地侧车独立沙箱冷启动鉴权隔离验收时 |
| [verify-data-migration](.dev-tools/cmd/verify-data-migration/README.md) | 数据迁移与故障恢复安全 | 落地多步跨版升级、备份回滚与局部损坏防护实测时 |
| [verify-subprocess-safety](.dev-tools/cmd/verify-subprocess-safety/README.md) | 子进程限流与进程树安全终止 | 落地 `ffmpeg`/侧车等外部子进程截断限流与进程树清理实测时 |
| [verify-security-policy](.dev-tools/cmd/verify-security-policy/README.md) | 安全策略判定验证 | 落地路径穿越守卫、HTML 消毒与外链拦截综合判定验收时 |
| [verify-build-cache](.dev-tools/cmd/verify-build-cache/README.md) | 云端构建缓存配置与同仓互通 | 核对日常 CI 与双发版流跨栈构建缓存复用与隔离时 |
| [verify-path-centralization](.dev-tools/cmd/verify-path-centralization/README.md) | 路径与文件名函数化归口（去硬拼接） | 收敛配置、数据、缓存与业务文件路径构造入口并补齐门禁时 |
| [verify-visual-tokens](.dev-tools/cmd/verify-visual-tokens/README.md) | 视觉色号与间距设计令牌化（去硬编码） | 收敛组件色号与间距为设计令牌并补齐静态门禁时 |

### 六、应用栈与原生 CDP 桌面实机插件原子（[应用验证插件](.dev-tools/general-verification-tools/README.md)）

| 验证原子 | 干嘛的 | 覆盖边界 |
| --- | --- | --- |
| [verify-app-lint](.dev-tools/general-verification-tools/verify-app-lint/README.md) | 前端与 Rust 静态检查插槽 | `tsc`、类型感知 ESLint（禁空 `catch`/悬空 Promise/三条治理门禁/面插件导入隔离）、Rust `clippy` 与 `--rust-test` |
| [verify-app-isolation](.dev-tools/general-verification-tools/verify-app-isolation/README.md) | 真实侧车与桌面双开隔离自检（真机） | 同机双侧车与双桌面并发隔离、目录锁、端口冲突与参数优先级 |
| [verify-app-testdata](.dev-tools/general-verification-tools/verify-app-testdata/README.md) | 知识库造数器真机端到端验收（真机） | 真实 Go 侧车 WebSocket RPC 核验、异常样本反证与安全回收 |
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

<!-- edm-dep: eucli-run.json @ 9225ba1c465b -->
