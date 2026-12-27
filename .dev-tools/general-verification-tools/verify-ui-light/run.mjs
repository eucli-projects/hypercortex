#!/usr/bin/env node
// 轻量快检档界面自动化验收原子（零外部依赖原生 CDP + 仓内自隔离会话）。
//
// 在临时隔离会话内编译（或复用）Go 侧车并拉起 dev-web-harness，用无头 Chromium/Edge
// 经原生 CDP 驱动真实页面完成仓库创建与刷新持久化回环；结束后硬核验端口关闭、
// 哨兵用户主目录零越界、截图报告完整与源码工作区零污染。
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  addInitScript,
  attachPageTarget,
  captureScreenshot,
  clickSelector,
  collectDiagnostics,
  createSession,
  evaluate,
  launchHeadlessBrowser,
  navigate,
  pressKey,
  reload,
  reserveLoopbackPort,
  resolveBrowserExecutable,
  samePath,
  setViewport,
  waitForCondition,
  waitForPageTarget,
} from '../../common/node-cdp/index.mjs'

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..', '..', '..')
const HARNESS_SCRIPT = path.join(REPO_ROOT, 'scripts', 'dev-web-harness.mjs')
const IS_WINDOWS = process.platform === 'win32'

const DEV_ENDPOINT_ROUTE = '/__hypercortex_dev_endpoint'
const SIDECAR_EXE_NAME = IS_WINDOWS ? 'hypercortex-backend.exe' : 'hypercortex-backend'
const REPORT_FILE = 'verify-ui-light.report.json'
const SCREENSHOT_FILE = 'ui-light-verified.png'
const SCREENSHOT_MIN_BYTES = 1024
const EXPECTED_REPO_TITLE = '烟测仓库-01'
const DEV_ENDPOINT_REQUEST_TIMEOUT_MS = 5_000

const HELP_TEXT = `轻量快检档界面自动化验收（verify-ui-light）

用法：
  node .dev-tools/general-verification-tools/verify-ui-light/run.mjs [选项]

选项：
  --backend-exe <path>  复用指定 ${SIDECAR_EXE_NAME}；缺省在临时隔离会话内现场编译
  -h, --help            显示本帮助
`

export function parseArgs(argv) {
  const options = { backendExe: '', help: false }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--backend-exe') {
      const value = argv[index + 1]
      if (!value || value.startsWith('-')) throw new Error('参数 --backend-exe 缺少取值')
      options.backendExe = value
      index += 1
      continue
    }
    if (arg === '-h' || arg === '--help') {
      options.help = true
      continue
    }
    throw new Error(`未知参数：${arg}；使用 --help 查看用法`)
  }
  return options
}

function buildBackend(tempDir) {
  const backendExe = path.join(tempDir, SIDECAR_EXE_NAME)
  process.stdout.write(`[verify-ui-light] 编译最新 Go 侧车到临时目录：${backendExe}\n`)
  const result = spawnSync('go', ['-C', 'backend-go', 'build', '-trimpath', '-o', backendExe, '.'], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    windowsHide: true,
    timeout: 180_000,
  })
  if (result.error) throw new Error(`无法启动 go build：${result.error.message}`)
  if (result.status !== 0) throw new Error(`go build 失败（退出码 ${result.status}）`)
  if (!fs.existsSync(backendExe)) throw new Error(`go build 未产出侧车：${backendExe}`)
  return backendExe
}

const INIT_ERROR_CAPTURE_SCRIPT = `
window.__hypercortexVerifyErrors = []
window.addEventListener('error', (event) => {
  window.__hypercortexVerifyErrors.push('error: ' + String(event.message || event.type))
})
window.addEventListener('unhandledrejection', (event) => {
  window.__hypercortexVerifyErrors.push('unhandledrejection: ' + String(event.reason))
})
`

const WORKSPACE_STATE_EXPRESSION = `(() => {
  const initFailDialog = Array.from(document.querySelectorAll('[role="dialog"]'))
    .find(el => (el.textContent || '').includes('初始化失败'))
  if (initFailDialog) {
    return { ready: false, initFailure: (initFailDialog.textContent || '').trim() || '初始化失败弹窗' }
  }
  const btn = document.querySelector('button[aria-label="切换仓库"]')
  if (!btn) return { ready: false, initFailure: null, title: '' }
  const cs = getComputedStyle(btn)
  const visible = cs.display !== 'none' && cs.visibility !== 'hidden' && btn.getBoundingClientRect().width > 0
  return {
    ready: visible && !btn.disabled,
    initFailure: null,
    title: (btn.textContent || '').trim(),
  }
})()`

async function waitForDevEndpoint(webPort, dataDir, harness) {
  const url = `http://127.0.0.1:${webPort}${DEV_ENDPOINT_ROUTE}`
  return waitForCondition(
    'dev-web 开发桥接端点',
    async () => {
      if (harness.exited()) {
        throw new Error(`dev-web-harness 提前退出：\n${harness.stderr() || harness.stdout()}`)
      }
      let response
      try {
        response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(DEV_ENDPOINT_REQUEST_TIMEOUT_MS) })
      } catch {
        return null
      }
      if (!response.ok) return null
      const cacheControl = String(response.headers.get('cache-control') ?? '')
      const endpoint = await response.json()
      const endpointUrl = String(endpoint?.url ?? '')
      const endpointToken = String(endpoint?.token ?? '')
      const endpointDataDir = String(endpoint?.dataDir ?? '')
      const valid =
        cacheControl.toLowerCase().includes('no-store') &&
        endpointUrl.startsWith('ws://127.0.0.1:') &&
        endpointToken.length > 0 &&
        endpointDataDir.length > 0 &&
        samePath(endpointDataDir, dataDir)
      if (!valid) {
        throw new Error(`开发桥接端点校验失败：${JSON.stringify({ status: response.status, cacheControl, endpoint })}`)
      }
      return {
        status: response.status,
        cacheControl,
        url: endpointUrl,
        dataDir: endpointDataDir,
        tokenPresent: true,
      }
    },
    { timeoutMs: 60_000, intervalMs: 250 },
  )
}

async function waitForWorkspaceReady(connection, label) {
  const state = await waitForCondition(
    `${label}：默认仓库工作区就绪`,
    async () => {
      const s = await evaluate(connection, WORKSPACE_STATE_EXPRESSION)
      if (s?.initFailure) return { initFailure: s.initFailure }
      return s?.ready ? s : null
    },
    { timeoutMs: 60_000, intervalMs: 150 },
  )
  if (state.initFailure) throw new Error(`出现初始化失败弹窗：${state.initFailure}`)
  return state
}

async function runVerification(options) {
  const session = createSession('hc-ui-light', { repoRoot: REPO_ROOT })
  let browser = null
  let connection = null
  let diagnostics = null
  let keepOnFailure = false

  const report = {
    ok: false,
    suite: 'verify-ui-light',
    sessionId: session.id,
    pageUrl: null,
    dataDir: session.dataDir,
    expectedRepoTitle: EXPECTED_REPO_TITLE,
    activeRepoTitle: '',
    endpoint: null,
    checks: [],
    consoleErrors: [],
    pageErrors: [],
    inPageErrors: [],
    screenshot: SCREENSHOT_FILE,
    generatedAt: null,
    error: null,
  }

  const check = (name, condition, detail) => {
    if (!condition) {
      throw new Error(`断言失败：${name}${detail ? `；${detail}` : ''}`)
    }
    report.checks.push(name)
  }

  try {
    let backendExe = options.backendExe ? path.resolve(options.backendExe) : ''
    if (backendExe) {
      if (!fs.existsSync(backendExe) || !fs.statSync(backendExe).isFile()) {
        throw new Error(`--backend-exe 指向的文件不存在：${backendExe}`)
      }
      process.stdout.write(`[verify-ui-light] 复用侧车：${backendExe}\n`)
    } else {
      backendExe = buildBackend(session.tempDir)
    }

    const webPort = session.trackPort(await reserveLoopbackPort())
    const pageUrl = `http://127.0.0.1:${webPort}/`
    report.pageUrl = pageUrl

    const viteCacheDir = path.join(session.tempDir, 'vite-cache')
    const harness = session.spawn(
      'dev-web-harness',
      process.execPath,
      [
        HARNESS_SCRIPT,
        '--web-port',
        String(webPort),
        '--data-dir',
        session.dataDir,
        '--temp-dir',
        session.tempDir,
        '--backend-exe',
        backendExe,
        '--vite-cache-dir',
        viteCacheDir,
      ],
      {
        cwd: REPO_ROOT,
        env: session.isolatedEnv(),
      },
    )

    const endpoint = await waitForDevEndpoint(webPort, session.dataDir, harness)
    report.endpoint = endpoint
    const backendPort = Number(new URL(endpoint.url).port)
    if (Number.isInteger(backendPort) && backendPort > 0) session.trackPort(backendPort)

    const executablePath = resolveBrowserExecutable()
    browser = await launchHeadlessBrowser({
      executablePath,
      profileDir: path.join(session.tempDir, 'browser-profile'),
    })
    const targets = await waitForPageTarget(browser.port)
    connection = await attachPageTarget(targets[0])
    diagnostics = collectDiagnostics(connection)

    await setViewport(connection, 1280, 800)
    await addInitScript(connection, INIT_ERROR_CAPTURE_SCRIPT)
    await navigate(connection, pageUrl, { timeoutMs: 60_000 })

    await waitForWorkspaceReady(connection, '首屏')
    check('首屏默认仓库工作区就绪', true)

    // 真实交互回环：切换仓库菜单 → 新建仓库弹窗 → 输入并提交。
    await clickSelector(connection, 'button[aria-label="切换仓库"]')
    await waitForCondition(
      '仓库菜单出现新建仓库入口',
      () =>
        evaluate(
          connection,
          `Array.from(document.querySelectorAll('[role="menuitem"]')).some(el => (el.textContent || '').includes('新建仓库…') && el.getBoundingClientRect().width > 0)`,
        ),
      { timeoutMs: 30_000, intervalMs: 100 },
    )
    await clickSelector(connection, '[role="menuitem"]:has-text("新建仓库…")')

    await waitForCondition(
      '新建仓库弹窗打开',
      () =>
        evaluate(
          connection,
          `(() => {
            const dlg = Array.from(document.querySelectorAll('[role="dialog"]')).find(el => (el.textContent || '').includes('新建仓库'))
            return Boolean(dlg && dlg.querySelector('input'))
          })()`,
        ),
      { timeoutMs: 30_000, intervalMs: 100 },
    )

    const filled = await evaluate(
      connection,
      `(() => {
        const dlg = Array.from(document.querySelectorAll('[role="dialog"]')).find(el => (el.textContent || '').includes('新建仓库'))
        const input = dlg ? dlg.querySelector('input') : null
        if (!input) return false
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
        input.focus()
        if (setter) setter.call(input, ${JSON.stringify(EXPECTED_REPO_TITLE)})
        else input.value = ${JSON.stringify(EXPECTED_REPO_TITLE)}
        input.dispatchEvent(new Event('input', { bubbles: true }))
        input.dispatchEvent(new Event('change', { bubbles: true }))
        return input.value === ${JSON.stringify(EXPECTED_REPO_TITLE)}
      })()`,
    )
    check('新建仓库弹窗输入仓库名称', filled === true)

    await waitForCondition(
      '新建仓库弹窗创建按钮可用',
      () =>
        evaluate(
          connection,
          `(() => {
            const dlg = Array.from(document.querySelectorAll('[role="dialog"]')).find(el => (el.textContent || '').includes('新建仓库'))
            const btn = dlg ? Array.from(dlg.querySelectorAll('button')).find(b => (b.textContent || '').trim() === '创建') : null
            return Boolean(btn && !btn.disabled)
          })()`,
        ),
      { timeoutMs: 10_000, intervalMs: 100 },
    )

    const submitted = await evaluate(
      connection,
      `(() => {
        const dlg = Array.from(document.querySelectorAll('[role="dialog"]')).find(el => (el.textContent || '').includes('新建仓库'))
        const btn = dlg ? Array.from(dlg.querySelectorAll('button')).find(b => (b.textContent || '').trim() === '创建') : null
        if (!btn) return false
        btn.click()
        return true
      })()`,
    )
    check('点击新建仓库创建按钮', submitted === true)

    const updatedTitle = await waitForCondition(
      '仓库切换按钮文本更新为新仓库',
      async () => {
        const title = await evaluate(
          connection,
          `String(document.querySelector('button[aria-label="切换仓库"]')?.textContent || '').trim()`,
        )
        return title === EXPECTED_REPO_TITLE ? title : null
      },
      { timeoutMs: 60_000, intervalMs: 150 },
    )
    report.activeRepoTitle = updatedTitle
    check('新建仓库后切换按钮文本更新', report.activeRepoTitle === EXPECTED_REPO_TITLE)

    // 刷新页面，验证新建仓库已由真实后台写入隔离数据目录。
    await reload(connection, { timeoutMs: 60_000 })
    const afterReload = await waitForWorkspaceReady(connection, '刷新后')
    check('刷新后默认仓库工作区仍就绪', true)

    let persisted = afterReload.title === EXPECTED_REPO_TITLE
    if (!persisted) {
      await clickSelector(connection, 'button[aria-label="切换仓库"]')
      persisted = Boolean(
        await waitForCondition(
          '仓库菜单出现烟测仓库',
          () =>
            evaluate(
              connection,
              `Array.from(document.querySelectorAll('[role="menuitem"]')).some(el => (el.textContent || '').includes(${JSON.stringify(EXPECTED_REPO_TITLE)}))`,
            ),
          { timeoutMs: 30_000, intervalMs: 100 },
        ),
      )
      await pressKey(connection, 'Escape')
    }
    check('刷新后烟测仓库已持久化', persisted)

    const screenshotPath = path.join(session.evidenceDir, SCREENSHOT_FILE)
    const screenshotBytes = await captureScreenshot(connection, screenshotPath)
    check('页面截图大于 1KB', screenshotBytes > SCREENSHOT_MIN_BYTES, `${screenshotBytes} 字节`)

    const inPageErrors = await evaluate(
      connection,
      `Array.isArray(window.__hypercortexVerifyErrors) ? window.__hypercortexVerifyErrors.slice() : null`,
    )
    check('页面异常监听器已安装', Array.isArray(inPageErrors))
    report.inPageErrors = Array.isArray(inPageErrors) ? inPageErrors : []
    report.consoleErrors = diagnostics.consoleErrors.slice()
    report.pageErrors = diagnostics.pageErrors.slice()
    check('console error 为 0', report.consoleErrors.length === 0, JSON.stringify(report.consoleErrors.slice(0, 8)))
    const uncaught = [...report.pageErrors, ...report.inPageErrors]
    check('页面未捕获异常为 0', uncaught.length === 0, JSON.stringify(uncaught.slice(0, 8)))

    diagnostics.dispose()
    diagnostics = null
    connection.close()
    connection = null
    await browser.close()
    browser = null

    await session.stopAll()
    await session.assertTrackedPortsClosed()
    session.assertSentinelClean('verify-ui-light')
    session.assertWorkspaceClean('verify-ui-light')

    report.ok = true
    report.generatedAt = new Date().toISOString()
    session.writeEvidenceJson(REPORT_FILE, report)
    process.stdout.write(
      `[verify-ui-light] PASS | session=${session.id} | checks=${report.checks.length} | screenshot=${screenshotBytes}B\n`,
    )
    return 0
  } catch (error) {
    keepOnFailure = true
    report.error = String(error?.message || error)
    report.generatedAt = new Date().toISOString()
    const reportPath = session.writeEvidenceJson(REPORT_FILE, report)
    process.stderr.write(`[verify-ui-light] FAIL：${report.error}\n`)
    process.stderr.write(`[verify-ui-light] 留证报告：${reportPath}\n`)
    return 1
  } finally {
    diagnostics?.dispose()
    connection?.close()
    if (browser) await browser.close()
    await session.close({ keepDir: keepOnFailure, verifyPorts: false })
  }
}

async function main() {
  let options
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (error) {
    process.stderr.write(`[verify-ui-light] 参数错误：${error.message}\n${HELP_TEXT}`)
    process.exitCode = 2
    return
  }
  if (options.help) {
    process.stdout.write(HELP_TEXT)
    return
  }
  process.exitCode = await runVerification(options)
}

const isDirectRun =
  process.argv[1] !== undefined &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url

if (isDirectRun) {
  main()
}
