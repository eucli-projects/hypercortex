> 归属：[开发工具](../README.md)

# dev-preview：本地隔离预览启动器

为 `hypercortex` 一键拉起零污染的本地隔离桌面预览实例（Windows）：按需构建或复用开发包（构建期间通过 `schema-guard.mjs` 保护 `src-tauri/gen/schemas/*.json` 零污染）、将应用包复制到临时目录（移除副本内可能携带的 `launch.local.json`）、按测试数据预设灌入隔离数据目录、自动分配空闲 WebView2 CDP 端口并探活工作区与侧车连接就绪后向 `stdout` 输出单行 JSON 就绪信息，退出时回收进程树、CDP/侧车端口与临时目录。

## 运行方式

```powershell
# 一键启动独立预览（默认 showcase 预设）
node .dev-tools/dev-preview/run.mjs

# 复用已有开发包并以静默模式启动空知识库预览
node .dev-tools/dev-preview/run.mjs --no-build --preset fresh-empty --headless

# 或通过仓根动作清单直接触发
go -C .dev-tools run ./cmd/run-actions --root .. dev-preview
```

## 常用参数

| 参数 | 说明 | 默认值 |
| --- | --- | --- |
| `--preset <name>` | 测试数据预设：`showcase`、`fresh-empty`、`stress-vault`、`none` | `showcase` |
| `--instance <id>` | 显式实例 ID | 自动生成 |
| `--data-dir <absPath>` | 显式隔离实例根目录（传入时退出不会删除） | 自动创建临时目录 |
| `--keep-data` | 退出时保留自动创建的临时实例目录 | `false` |
| `--no-build` | 跳过 `pnpm run build:app:dev`，复用 `dist-app/v5-windows-dev/package` 已有开发包 | `false` |
| `--exe <absPath>` | 显式指定 `hypercortex-app.exe` 路径（同目录需包含 `hypercortex-backend.exe`，跳过构建） | 自动探测开发包 |
| `--headless` | 静默隐藏窗口启动（`--fw-launched --fw-action hide`） | `false` |
| `--cdp-port <0\|1024-65535>` | WebView2 CDP 端口（`0` 表示自动分配空闲回环端口） | `0` |
| `--ready-file <absPath>` | 原子写入 JSON 就绪信息到指定路径 | 空 |
| `--stop-on-stdin-eof` | 监听 stdin EOF 或 `stop` 行以优雅退出 | `false` |
| `-h`, `--help` | 显示命令行帮助 | `false` |

## 离线自测

```powershell
go -C .dev-tools run ./cmd/run-actions --root .. atom-test-app-plugins
```

<!-- edm-dep: .dev-tools/dev-preview/args.mjs @ 94c6096f3019 -->
<!-- edm-dep: .dev-tools/dev-preview/run.mjs @ 94c6096f3019 -->
