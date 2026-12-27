> 归属：[应用验证插件](../README.md)

# verify-app-testdata

## 用途

在仓内临时隔离会话（`node-cdp`）内以真实编译的 `backend-go` 侧车与 `dev-web-harness`，闭环验收知识库 `eucli-testdata` 生成器产物；并用冻结异常样本反证侧车的启动期失败语义与生成器的安全回收能力。

## 运行命令

```bash
node .dev-tools/general-verification-tools/verify-app-testdata/run.mjs
```

或经动作清单：

```bash
go -C .dev-tools run ./cmd/run-actions --root .. atom-app-testdata
```

## 验收内容

### 场景 A：隔离会话 + 真实侧车 RPC

1. 创建临时隔离会话（独立数据目录、临时目录、哨兵用户主目录与动态回环端口）；
2. 用 `eucli-testdata generate --preset showcase` 灌入主展示集，再以 `--append --topics custom-inject` 注入定向标记；
3. 拉起 `scripts/dev-web-harness.mjs`（真实 Go 侧车 + 隔离缓存 Vite）；
4. 轮询 `/__hypercortex_dev_endpoint` 并经真实 WebSocket RPC 逐项核验：
   - `hypercortex.repos.list` / `hypercortex.repos.activate`
   - `hypercortex.notes.loadIndex` / `hypercortex.favorites.tryLoad`
   - `hypercortex.refs.loadIndex` / `hypercortex.search.query`
   - `hypercortex.assets.list` / `hypercortex.assets.readDataUrl`（含 PNG 魔数与逐字节比对）
   - `hypercortex.access.load`（`port === 0` 且含占位密钥） / `hypercortex.trash.list`
5. 停止托管进程后断言端口全部关闭、哨兵主目录全空、源码工作区零污染。

### 场景 B：冻结异常样本反证与安全回收

1. 生成 `corrupt-and-legacy` 变体，分别验证 `future-version` 与 `corrupt-migrations` 侧车显式失败且不覆盖原始损坏字节；
2. 验证 `eucli-testdata clean` 删除合法生成目录，并拒绝清理不含清单的普通目录。
