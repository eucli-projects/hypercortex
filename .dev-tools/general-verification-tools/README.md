> 归属：[开发工具与分支适配器总览](../README.md)

# 通用验证原子

本目录收纳与具体业务无关、可跨项目复用的长期验证工具。每个子目录都是一个独立的「验证原子」，拥有自己的入口、测试与说明；验证命令只依赖 Node 标准库与对应的外部扫描器，不进入产品源码。

## 验证原子清单

| 工具 | 干嘛的 | 入口 |
| --- | --- | --- |
| [verify-static-lint](verify-static-lint/README.md) | 三语言统一静态检查：`tsc --noEmit`、`eslint .`、`backend-go` / `hyp-cli` 双 Go 模块 `golangci-lint`、Rust `cargo clippy -- -D warnings`；`--rust-test` 复用同一零污染保护执行 Rust 单测 | `node verify-static-lint/run.mjs` |
| [verify-secret-scan](verify-secret-scan/README.md) | 基于 gitleaks 的静态密钥扫描，覆盖工作树、暂存区与全历史 | `node verify-secret-scan/run.mjs` |
| [verify-doc-check](verify-doc-check/README.md) | 静态文档体检：基于 `edm` 校验死链、野文档、根 `README.md` 一跳直达硬门禁（`depth-exceeded`）与全部 Git 依赖锚点 | `node verify-doc-check/run.mjs` |
| [verify-isolation](verify-isolation/README.md) | 完整自隔离自检器：同机双实例并发隔离、数据目录锁冲突、端口冲突、参数覆盖优先级（`CLI > Env > launch.local.json`）、哨兵主目录零越界与停机清零 | `node verify-isolation/run.mjs` |
| [verify-ui-light](verify-ui-light/README.md) | 轻量快检档界面验收：`localinst` 隔离会话拉起真实 Go 后台与 Vite，无头 Chromium/Edge 原生 CDP 完成仓库创建与持久化回环 | `node verify-ui-light/run.mjs` |
| [verify-ui-property](verify-ui-property/README.md) | 界面级随机属性探索：`localinst` 隔离会话拉起真实后台与 Vite，无头 Chromium/Edge 原生 CDP 按确定性伪随机序列执行多步加权交互并逐步校验硬不变量，失败留存最小复现信息 | `node verify-ui-property/run.mjs` |
| [verify-external-sync](verify-external-sync/README.md) | 外部 CLI 同步防误冲突实机验收：`localinst` 隔离会话编译最新 Go 侧车与 `hyp` CLI，驱动无头 Chromium/Edge 原生 CDP 与真实外部 CLI 端到端验证文本阅读态、导图编辑态就地刷新及真实冲突解决 | `node verify-external-sync/run.mjs` |
| [verify-desktop-silent](verify-desktop-silent/README.md) | 完整静默实机档验收：临时隔离目录桌面副本、Win32 隐藏窗口硬核验、真机 WebView2 原生 CDP 运行时断言与进程树/端口清零 | `node verify-desktop-silent/run.mjs` |
| [verify-testdata](verify-testdata/README.md) | 测试数据生成器端到端验收：`localinst` 隔离会话、真实侧车 WebSocket RPC 载荷核验、冻结异常样本反证与 `clean` 安全回收 | `node verify-testdata/run.mjs` |

## `eucli-run` 封装入口

底层原子统一由仓根 `eucli-run.json` 的 `atom-*` 动作声明，下列封装均通过 `node scripts/run-eucli-actions.mjs <动作名>` 直接驱动（与 GitHub Actions Windows 云端 CI 共享同一入口），也可通过 `eucli-run` 调用：

| 封装 | 串行动作 | 用途 |
| --- | --- | --- |
| `verify-static` | `atom-static-lint` → `atom-secret-scan` → `atom-doc-check` → `atom-version-check` | 静态检查、密钥扫描、文档一跳门禁与版本一致性 |
| `verify-unit` | `atom-test-build` → `atom-test-unit` → `atom-test-cli` → `atom-test-go` → `atom-test-rust` → `atom-test-property` → `atom-test-secret-scan` → `atom-test-doc-check` → `atom-test-testdata` → `atom-test-localinst` → `atom-test-ci-route` → `atom-test-dev-preview` | 构建脚本单测、前端单测、双 Go 模块单测、Rust 单测、属性测试、密钥扫描与文档体检单测、测试数据生成器单测、自隔离库、云端路由与 `dev-preview` 离线自测 |
| `verify-ui-fast` | `atom-ui-light` → `atom-ui-property` | 轻量快检档界面验收与界面级随机属性探索 |
| `verify-instances` | `ci-route`（默认路由至云端 CI） | 默认接管/触发云端 CI 全量真机自隔离验收 |
| `verify-instances-local` | `atom-verify-isolation` → `atom-inst-testdata` → `verify-ui-fast` → `atom-external-sync` → `atom-desktop-silent` | 本机兜底与 Windows 云端 CI 实际执行的实机自隔离验收：多实例并发与锁/端口冲突自检、测试数据端到端、两档界面验收、外部 CLI 同步防误冲突实机验收与完整静默实机档 |
| `verify-fast` | `verify-static` → `atom-test-property` → `atom-ui-light` | 静态检查、代码级属性测试与轻量界面验收的快速组合 |
| `verify-all` | `ci-route`（默认路由至云端 CI） | 默认接管/触发云端 CI 整仓全量验收 |
| `verify-all-local` | `verify-static` → `verify-unit` → `verify-instances-local` | 本机兜底的顶层全量闭环：静态检查、全部单测与全部实机自隔离验收 |

属性测试与随机探索相关动作：

- `atom-test-property`：`pnpm run test:property`，以 `vitest.property.config.ts` 执行 `src/**/*.property.test.ts`；
- `atom-ui-property`：`node .dev-tools/general-verification-tools/verify-ui-property/run.mjs`，界面级随机属性探索的默认 24 步入口。

密钥扫描与文档体检相关动作：

- `atom-secret-scan`：以仓根 `.gitleaks.toml` 依次执行 `dir`、`staged`、`git` 三种范围的静态密钥扫描（默认 `all`）；
- `atom-test-secret-scan`：密钥扫描原子的参数解析、三级定位与真实 `gitleaks` 负向反证单测；
- `atom-doc-check`：调用本机 `edm` 执行全仓严格文档体检与一跳直达硬门禁；
- `atom-test-doc-check`：文档体检原子的参数解析、三级定位与真实 `edm` 两跳/死链负向反证单测。

测试数据生成器相关动作：

- `testdata-list`：`node .dev-tools/eucli-testdata/cli.mjs list`，列出生成器预设与主题清单；
- `atom-test-testdata`：并行执行生成器单测与 `verify-testdata` 纯函数单测；
- `atom-inst-testdata`：`node .dev-tools/general-verification-tools/verify-testdata/run.mjs`，真实隔离实例端到端验收。
- `atom-test-localinst`：自隔离工具库与 `verify-isolation` 纯函数单测。
- `atom-verify-isolation`：`node .dev-tools/general-verification-tools/verify-isolation/run.mjs`，完整多实例并发隔离与锁/端口/优先级自检。

在仓库根运行封装：

```text
node scripts/run-eucli-actions.mjs --list
node scripts/run-eucli-actions.mjs verify-static
node scripts/run-eucli-actions.mjs verify-unit
eucli-run run hypercortex verify-fast
```

封装统一由仓库内置零依赖执行器 `scripts/run-eucli-actions.mjs` 驱动：按动作名读取仓根 `eucli-run.json` 并串行执行，任一失败立即透传退出码，并以环境变量调用栈阻止循环引用与超深嵌套；云端 Windows CI（`.github/workflows/ci.yml`）全量执行 `verify-static`、`verify-unit`、`package` 与 `verify-instances-local`（避免触发 `ci-route` 防递归守卫）。

<!-- edm-dep: eucli-run.json @ 5f8b6b52587d -->
