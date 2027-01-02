> 归属：[文档总索引](README.md)

# 开发、构建与测试

本应用采用 Tauri v2（Rust）+ React/Vite（pnpm）+ Go sidecar 架构，仓内附带独立 Go CLI 子模块（见 [hyp-cli/README.md](../hyp-cli/README.md)），开发与治理底座对齐 `eucli-repo-base` 与 `eucli-test-base`。完整脚本清单以 `package.json` 为准，应用声明以 `fw-app.json` 为准，模板版本印记以 `eucli-templates.json` 为准。

如需自定义输出目录或多实例并行调试，先看 [dev/README.md](../dev/README.md) 与 [launch/README.md](../launch/README.md)。

## 常用开发与构建入口

```powershell
pnpm run tauri:dev           # 开发启动（前端端口按 launch/launch.local.json 对齐）
pnpm run build:backend       # 编译 Go sidecar
pnpm run build:ui            # typecheck + backend + vite + resources
pnpm run build:app:dev       # 装配开发态程序目录
pnpm run build:app           # 装配正式态程序目录
pnpm run apps:version:check  # 校验版本号一致性
pnpm run face:new            # 生成新笔记面脚手架
```

## 自动化验证

本地与云端共享同一套基于仓根 `eucli-run.json` 的动作清单，统一由纯标准库 Go 动作执行器 `go -C .dev-tools run ./cmd/run-actions --root .. <动作名>`（或 `eucli-run`）驱动：

| 命令 | 用途 |
| --- | --- |
| `go -C .dev-tools run ./cmd/run-actions --root .. --list` | 查看全部可用动作名 |
| `go -C .dev-tools run ./cmd/run-actions --root .. verify-static` | 静态门禁：Go Lint（`.dev-tools` / `backend-go` / `hyp-cli`）+ 前端/Rust Lint + 密钥扫描 + 文档一跳门禁 + 四颗通用基线原子（`verify-ssot`/`verify-lint-baseline`/`verify-timeout-baseline`/`verify-testdata --static`）+ 测试体系元自检（含 `SIZE-01`/`CI-01/02`/`ISO-02`/`TPL-01`）+ 版本一致性 |
| `go -C .dev-tools run ./cmd/run-actions --root .. verify-unit` | 全量单测与属性测试（Go 底座、`backend-go`、`hyp-cli`、Rust、构建脚本、前端单测/契约棘轮/属性测试与原生 CDP / 造数插件自测） |
| `go -C .dev-tools run ./cmd/run-actions --root .. verify-fast` | 本机快速闭环：`verify-static` → `verify-unit` |
| `go -C .dev-tools run ./cmd/run-actions --root .. dev-preview` | 一键拉起本地隔离桌面预览实例（详情见 [.dev-tools/dev-preview/README.md](../.dev-tools/dev-preview/README.md)） |
| `go -C .dev-tools run ./cmd/run-actions --root .. verify-ui-fast` | 轻量界面验收 + 界面随机属性探索（原生 CDP） |
| `go -C .dev-tools run ./cmd/run-actions --root .. package` | 正式编译并装配 Windows 商店基础成品包（zip） |
| `go -C .dev-tools run ./cmd/run-actions --root .. verify-instances` | 默认路由到云端 CI 执行全量真机自隔离与可复现构建验收并在结束后自动归档日志（未提交/未推送时拦截并提示） |
| `go -C .dev-tools run ./cmd/run-actions --root .. verify-instances-local` | 本机兜底：底座隔离/造数 + `backend-go`/`hyp-cli` 可复现构建 + 性能基准 + 按仓定制占位提示 + 真实侧车/桌面隔离 + 知识库造数 RPC + 两档原生 CDP 界面 + 外部 CLI 同步防冲突 + 静默真机桌面 |
| `go -C .dev-tools run ./cmd/run-actions --root .. verify-all` | 默认路由到云端 CI 执行整仓全量验收（复用已有结果或按 30 秒间隔接管） |
| `go -C .dev-tools run ./cmd/run-actions --root .. verify-all-local` | 本机兜底：整仓全量验收（`verify-static` → `verify-unit` → `verify-instances-local`） |
| `go -C .dev-tools run ./cmd/run-actions --root .. testdata-list` | 查看知识库测试数据生成器预设与主题清单 |
| `go -C .dev-tools run ./cmd/run-actions --root .. ci-status` | 查看最近 5 次云端 CI 运行状态（`gh run list --limit 5`） |
| `go -C .dev-tools run ./cmd/run-actions --root .. ci-watch` | 以 30 秒间隔跟踪云端 CI 并透传退出码（`gh run watch --interval 30 --exit-status`） |
| `go -C .dev-tools run ./cmd/run-actions --root .. ci-logs-sync` | 增量补拉最近 100 次云端测试与发版完整日志、步骤耗时与汇总索引至本机滚动档案 |

底层 `atom-*` 原子与上层 `verify-*` 自由叠层封装的真实契约以 `eucli-run.json` 为准；各原子职责与完整用法见：

- [开发工具总索引](../.dev-tools/README.md)
- [共享支撑底座](../.dev-tools/common/README.md)
- [跨平台动作执行器](../.dev-tools/cmd/run-actions/README.md)
- [默认云端 CI 路由器](../.dev-tools/cmd/ci-route/README.md)
- [云端日志滚动档案](../.dev-tools/cmd/ci-logs/README.md)
- [本地隔离预览启动器](../.dev-tools/dev-preview/README.md)
- [知识库测试数据生成器](../.dev-tools/eucli-testdata/README.md)
- [应用验证插件](../.dev-tools/general-verification-tools/README.md)

## Windows 云端 CI 与分支协作流

仓库通过 [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) 在 GitHub Actions `windows-latest` 上运行薄外壳云端验证（直接调用 `go -C .dev-tools run ./cmd/run-actions --root ..`）：

- **云端自动执行**：`verify-static` → `verify-unit` → `package` → `verify-instances-local` → 上传 14 天构建产物。同时由独立轻量工作流 [`.github/workflows/doc-check.yml`](../.github/workflows/doc-check.yml) 调用 `eucli-doc-manager` 共享可复用工作流在十余秒内完成严格文档体检（纯 `**/*.md` 文档变更经 `paths-ignore` 自动跳过重型 `ci.yml`）。
- **零外部租约依赖**：全部实例验收均由仓内零依赖 [`.dev-tools/common/`](../.dev-tools/common/README.md) 与应用自身 CLI/Env 参数化（`CLI > Env > launch.local.json > 默认值`）完成，本地与云端行为完全一致。

推荐日常协作流程：

```powershell
# 1. 从最新 main 开独立开发分支（main 保持干净，不直接提交）
git switch main
git pull --ff-only
git switch -c feat/your-feature

# 2. 本地验证通过后推分支并提 PR，触发云端 Doc Check 与 Windows CI
git push -u origin feat/your-feature
go -C .dev-tools run ./cmd/run-actions --root .. ci-status
go -C .dev-tools run ./cmd/run-actions --root .. ci-watch

# 3. 确认云端全绿后经审批合入 main 并删除分支
gh pr create --base main --head feat/your-feature
```

<!-- edm-dep: package.json @ 07eeeea5e313 -->
<!-- edm-dep: fw-app.json @ 17432eb05d6a -->
<!-- edm-dep: eucli-run.json @ 9225ba1c465b -->
