# verify-desktop-silent

## 用途

在仓内临时隔离会话（`localinst`）内复制独立桌面应用副本，通过 CLI 参数（`--instance` / `--data-dir` / `--cdp-port` / `--fw-launched --fw-action hide`）静默启动真实 Tauri 客户端与 WebView2，并经原生 CDP 与 Win32 探针完成真机运行时、隐藏窗口与隔离性断言。

## 运行命令

```bash
# 默认：自动探测 dist-app/v5-windows/package 或 dist-app/v5-windows-dev/package
node .dev-tools/general-verification-tools/verify-desktop-silent/run.mjs

# 指定应用包目录，或在缺失时自动构建 dev 包
node .dev-tools/general-verification-tools/verify-desktop-silent/run.mjs --app-dir dist-app/v5-windows/package
node .dev-tools/general-verification-tools/verify-desktop-silent/run.mjs --build-if-missing
```

或经动作清单：

```bash
go -C .dev-tools run ./cmd/run-actions --root .. atom-desktop-silent
```

## 验收内容

1. **CDP 就绪**：`--cdp-port` 由 Tauri Host API 注入 WebView2，核验 `/json/version` 与 `/json/list` 应用页面目标就绪；
2. **真机静默**：Win32 可见应用窗口数为 `0`，`Tauri Window` 处于隐藏态，`MainWindowHandle` 为 `0` 或系统基础设施窗口；
3. **目录隔离**：`msedgewebview2.exe` 命令行指向 `<dataDir>/webview2`，继承的毒化 `WEBVIEW2_USER_DATA_FOLDER` 被清除且目录未创建，`single-instance.json` 收口于 `<dataDir>/single-instance.json`；
4. **运行时断言**：`window.__TAURI_INTERNALS__ === "object"`，默认仓库工作区就绪，重载后再次就绪，截图大于 `1KB`，`console error === 0` 且未捕获异常 `=== 0`；
5. **停机清零**：进程树回收后残留进程为 `0`、CDP 端口关闭、哨兵用户主目录全空、源码工作区零改动。
