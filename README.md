# HyperCortex

Fast Window v5 本地知识工作台，用于整理笔记、附件、收藏夹索引、关系图与阅读工作流（Tauri v2 壳 + Go sidecar 架构）。

**职责边界**
- 负责：由 Go sidecar 承载笔记、多面内容、版本快照、附件、收藏夹索引及外部访问 RPC 服务；桌面界面负责展示、编辑与交互流转（不改变底层存储语义）；配套提供独立 Go CLI `hyp`。
- 不负责：维护独立外部私有发布 CLI；桌面应用与独立 CLI 的打包封装、校验与发布统一由本仓 GitHub Actions 云端发布流程（基于 `eucli-projects/fast-window-release-workflows` 与 `eucli-projects/eucli-cli-release-workflows`）完成，无外部私有 CLI 依赖。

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

## 导航

| 文档 | 干嘛的 | 什么时候必读 |
| --- | --- | --- |
| [文档总索引](docs/README.md) | 专题文档入口（本地开发、构建与测试验证） | 准备本地启动、构建、新增面类型或跑测试时 |
| [命令行工具 (`hyp-cli/`)](hyp-cli/README.md) | 知识库统一读写 CLI `hyp` 的便携配置、无默认仓边界、退出码与构建 | 使用或维护 `hyp` 命令行工具时 |
| [开发配置 (`dev/`)](dev/README.md) | 本机编译产物、发版包输出目录与 ffmpeg 随迁规则 | 需要把构建/打包输出改到自定义目录时 |
| [启动配置 (`launch/`)](launch/README.md) | 多实例隔离标识、数据目录与开发服务器端口配置 | 本机多分支或同时运行多份实例时 |
| [开发工具 (`.dev-tools/`)](.dev-tools/README.md) | 仓内分支适配器配置说明 | 调整开分支自动生成规则时 |
