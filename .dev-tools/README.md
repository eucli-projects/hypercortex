> 归属：[仓库总入口](../README.md)

# .dev-tools：开发工具与分支适配器

本目录存放仓库级长期开发工具与分支适配器配置，与产品源码分离。

## 现有内容

- `adapter.toml`（契约 4）：供 `eucli-cf` 在开分支时读取，按模板 `launch/launch.example.json` 渲染生成当前分支专用的 `launch/launch.local.json`（不进 Git）。配置项语义见 [launch/README.md](../launch/README.md)。
- [ci-route/](ci-route/README.md)：重型验证默认云端 CI 路由器，将 `verify-all`、`verify-instances` 默认路由到 GitHub Actions 云端 CI，并保留 `verify-all-local`、`verify-instances-local` 作为纯本机兜底入口。
- [common/localinst/](common/README.md)：零第三方依赖的仓内自隔离与原生 CDP 共享底座（端口预占、临时隔离会话、哨兵主目录、工作区污染守卫与 Win32 进程树回收）。
- [dev-preview/](dev-preview/README.md)：本地隔离桌面预览启动器（按预设灌入测试数据、自动分配 CDP 端口、支持静默启动与退出自动回收）。
- [eucli-testdata/](eucli-testdata/README.md)：纯 Node ESM 零第三方依赖的 `hypercortex` 测试数据生成器，产出仓库池、多面笔记、收藏夹、附件、回收站与外部访问配置的可复现数据目录。
- [general-verification-tools/](general-verification-tools/README.md)：跨项目复用的长期验证原子（静态检查、密钥扫描、隔离自检、外部同步防冲突、界面验收、桌面静默与测试数据端到端验收）。

<!-- edm-dep: .dev-tools/adapter.toml @ a8319309bf42 -->
