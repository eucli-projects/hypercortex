# verify-ui-light

## 用途

在仓内临时隔离会话（`localinst`）内启动真实 `hypercortex-backend` 侧车与 Vite 开发服务器，通过无头 Chromium/Edge 原生 CDP 驱动真实页面完成仓库创建与刷新持久化回环；结束后自动回收进程树并核验端口关闭、哨兵主目录零越界与源码工作区零污染。

## 运行命令

```bash
# 默认：现场编译最新 Go 侧车到临时隔离目录并执行完整验收
node .dev-tools/general-verification-tools/verify-ui-light/run.mjs

# 复用已编译好的侧车
node .dev-tools/general-verification-tools/verify-ui-light/run.mjs --backend-exe D:\build\hypercortex-backend.exe
```

或经动作清单：

```bash
go -C .dev-tools run ./cmd/run-actions --root .. atom-ui-light
```

## 验收内容

1. 校验 `/__hypercortex_dev_endpoint`（HTTP `200`、`Cache-Control: no-store`、回环 WebSocket URL、令牌与隔离 `dataDir` 一致）；
2. 无头浏览器打开真实页面（`1280x800`），确认首屏默认仓库工作区就绪且无初始化失败弹窗；
3. 打开仓库切换菜单 → 新建仓库弹窗 → 输入 `烟测仓库-01` 并提交，断言切换按钮更新为新仓库；
4. 刷新页面后断言工作区重新就绪且 `烟测仓库-01` 已持久化落盘；
5. 截图大于 `1KB`，`console error === 0`，未捕获页面异常 `=== 0`；
6. 停机后断言端口关闭、哨兵用户主目录全空、源码工作区零改动。
