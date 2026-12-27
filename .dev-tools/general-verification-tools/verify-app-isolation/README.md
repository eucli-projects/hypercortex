> 归属：[应用验证插件](../README.md)

# verify-app-isolation

`hypercortex` 完整自隔离自检器（零外部租约依赖，纯 Node ESM）。

## 验证目标

1. **同机双实例并发隔离**：并发拉起两份 Go 侧车（以及 Windows 下的两份静默桌面实例），验证动态端口互不冲突、跨实例会话令牌返回 `401`、仓库写入互不串扰。
2. **数据目录锁冲突拒绝**：向正在运行的侧车数据目录再启第二份侧车，断言立即非零退出并报 `HYPERCORTEX_DATA_DIR_IN_USE`，且原实例状态不受影响。
3. **端口冲突显式拒绝**：向已被占用的回环端口启动侧车，断言非零退出且不输出 `ready` 帧。
4. **参数覆盖优先级**：验证 `CLI > Env > launch.local.json > 默认值`（含侧车 `-data-dir`/`-token`/`-port` 与桌面 `--instance`/`--data-dir`/`--backend-port`/`--cdp-port`、`HYPERCORTEX_*` 环境变量）。
5. **零越界与停机清零**：校验隔离实例的 `single-instance.json`、`webview2/` 与附件暂存均收口于 `<dataDir>`，停机后端口关闭、残留进程清零、哨兵用户主目录全空、源码工作区零污染。

## 运行方式

```bash
node .dev-tools/general-verification-tools/verify-app-isolation/run.mjs
# 仅测 Go 侧车隔离
node .dev-tools/general-verification-tools/verify-app-isolation/run.mjs --sidecar-only
# 复用已有侧车 / 桌面包
node .dev-tools/general-verification-tools/verify-app-isolation/run.mjs --backend-exe <path> --app-dir <dir>
# 经动作清单运行
go -C .dev-tools run ./cmd/run-actions --root .. atom-app-isolation
```
