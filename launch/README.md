> 归属：[仓库总入口](../README.md)

# launch：启动配置

让同一个 App 在一台机器上同时跑多份、互不干扰。

## 文件

- `launch.example.json`：示例，进 git。花括号里的是占位，开分支时由 eucli-cf 替换成这个分支的值。
- `launch.local.json`：真正生效的那份，不进 git。开分支时自动生成；手工使用时把示例复制过来，把占位换成实际的值。

## 配置项

| 项 | 作用 | 不写时 |
|---|---|---|
| `instance` | 实例名，追加到程序标识后，单实例锁与托盘标识按它区分 | 用默认标识 |
| `dataDir` | 实例根目录（绝对路径），其下放 `data`（应用数据）、`webview2`（内嵌浏览器内核数据）与隔离态 `single-instance.json` | 程序本体旁边 |
| `devServerPort` | 开发时前端开发服务器的端口（可被 `HYPERCORTEX_DEV_SERVER_PORT` 覆盖） | 1432 |
| `backendPort` | 可选：固定 Go 侧车监听端口（`0` 为动态分配，或 `1024-65535`） | `0`（动态分配） |
| `cdpPort` | 可选：主窗口 WebView2 远程调试端口（`1024-65535`，通过 Host API 直接注入） | 不开启 |

所有项均可省略；整个文件不存在时，App 按默认方式启动。

## 自隔离参数覆盖优先级

桌面客户端与 Go 侧车统一支持无外部托管器的自隔离启动，参数优先级严格为 **`CLI > Env > launch.local.json > 默认值`**，显式传入非法值一律快速失败：

| 层级 | CLI 参数 | 环境变量 | `launch.local.json` 字段 |
| --- | --- | --- | --- |
| 桌面壳实例名 | `--instance <name>` | `HYPERCORTEX_INSTANCE` | `instance` |
| 桌面壳数据目录 | `--data-dir <absPath>` | `HYPERCORTEX_DATA_DIR` | `dataDir` |
| 桌面壳侧车端口 | `--backend-port <port>` | `HYPERCORTEX_BACKEND_PORT` | `backendPort` |
| 桌面壳 CDP 端口 | `--cdp-port <port>` | `HYPERCORTEX_CDP_PORT` | `cdpPort` |
| Go 侧车直启 | `-data-dir` / `-token` / `-port` | `FW_APP_DATA_DIR` / `FW_APP_SESSION_TOKEN` / `FW_APP_PORT` | — |
| `hyp-cli` | `--data-dir <dir>` | `HYP_DATA_DIR` | — |

Go 侧车对数据目录持有跨进程排他文件锁（`.hypercortex.lock`），重复指向同一运行中数据目录时立即退出并报 `HYPERCORTEX_DATA_DIR_IN_USE`。

## 生效路径

- `pnpm run build:resources`（开发启动与开发构建都会执行）把 `launch.local.json` 复制到开发程序本体旁边；本地没有这份文件时，同时清掉本体旁边残留的旧副本。
- App 启动时按 `CLI > Env > 本体旁边 launch.local.json > 默认值` 解析配置。
- `pnpm run dev`（vite 配置）与 `pnpm run tauri:dev` 都按 `HYPERCORTEX_DEV_SERVER_PORT > devServerPort > 1432` 对齐前端开发服务器端口；可通过 `HYPERCORTEX_VITE_CACHE_DIR` 隔离 Vite 缓存目录。
- 正式发版包从不包含 `launch.local.json`。
- 自动化实机验证由仓内零依赖 `.dev-tools/common/node-cdp/` 会话驱动，见 [verify-app-isolation](../.dev-tools/general-verification-tools/verify-app-isolation/README.md) 与 [应用验证插件](../.dev-tools/general-verification-tools/README.md)。

<!-- edm-dep: launch/launch.example.json @ a8319309bf42 -->
