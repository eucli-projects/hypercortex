# verify-external-sync

## 用途

在仓内临时隔离会话（`localinst`）内现场编译最新 `hypercortex-backend` 侧车与 `hyp` CLI，拉起真实前后端与外部访问端口，经无头 Chromium/Edge 原生 CDP 与真实 `hyp` CLI 端到端验收外部改动同步与防误冲突机制。

## 运行命令

```bash
# 默认：现场编译最新 Go 侧车与 hyp CLI 并执行完整实机端到端验收
node .dev-tools/general-verification-tools/verify-external-sync/run.mjs

# 经动作清单运行
go -C .dev-tools run ./cmd/run-actions --root .. atom-external-sync
```

## 验收内容

1. 文本笔记阅读态打开时，真实 `hyp` CLI 并发修改标题/简介/正文以及清空简介，前端均就地刷新，无假脏标、无假冲突弹窗；
2. 思维导图笔记进入编辑态并经过引擎节流窗口后不自动变脏，连续多次真实 `hyp` CLI 改写导图均就地刷新且不触发循环冲突；
3. 存在真实本地未保存改动时，外部 `hyp` CLI 写入正常亮出冲突绿点并可经三栏对照窗选择采用外部版本且恢复干净；
4. `console error === 0`、未捕获异常 `=== 0`、截图大于 `1KB`、停机后全部跟踪端口关闭、哨兵主目录全空且源码工作区零污染。
