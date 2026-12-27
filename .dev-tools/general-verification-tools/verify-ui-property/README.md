# verify-ui-property

## 用途

在仓内临时隔离会话（`localinst`）内启动真实 `hypercortex-backend` 侧车与 Vite 开发服务器，用无头 Chromium/Edge 原生 CDP 驱动真实页面，按确定性 Mulberry32 伪随机序列连续执行多步加权交互，并在每一步后校验硬不变量。全程运行数据与缓存收口于临时目录，结束后回收进程树并核验端口关闭、哨兵主目录零越界与源码工作区零污染。

## 运行命令

```bash
# 默认：seed=20261210, steps=24
node .dev-tools/general-verification-tools/verify-ui-property/run.mjs

# 指定种子与步数复现
node .dev-tools/general-verification-tools/verify-ui-property/run.mjs --seed 20261210 --steps 24
```

或经动作清单：

```bash
go -C .dev-tools run ./cmd/run-actions --root .. atom-ui-property
```

## 动作池与不变量

- **确定性加权动作**：仓库切换菜单开合、快速搜索开合、快速搜索输入查询、侧栏导航浮层开合（`附件` / `全部笔记`）、视口尺寸切换、页面重载；
- **逐步硬不变量**：主工作区保持挂载、`切换仓库` 按钮健康、无初始化失败弹窗、`console error === 0`、未捕获页面异常 `=== 0`；
- **失败留证**：失败时保留隔离日志与证据目录，写入 `verify-ui-property.report.json`、`ui-property-failure.png` 与可复现命令。
