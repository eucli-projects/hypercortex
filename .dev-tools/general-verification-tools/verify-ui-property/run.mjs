#!/usr/bin/env node
// 界面级随机属性探索原子（零外部依赖原生 CDP + 仓内自隔离会话）。
//
// 在临时隔离会话内编译（或复用）Go 侧车并拉起 dev-web-harness，用无头 Chromium/Edge
// 经原生 CDP 驱动真实页面，按确定性 Mulberry32 伪随机序列连续执行加权交互动作，
// 并在每一步后校验硬不变量；失败时留存故障截图、完整动作轨迹与最小复现命令。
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
  fillSelector,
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
const REPORT_FILE = 'verify-ui-property.report.json'
const FINAL_SCREENSHOT = 'ui-property-final.png'
const FAILURE_SCREENSHOT = 'ui-property-failure.png'
const SCREENSHOT_MIN_BYTES = 1024
const DEFAULT_SEED = 20261210
const DEFAULT_STEPS = 24
const MAX_SEED = 0xffffffff
const MAX_STEPS = 500
const REPRODUCE_ENTRY = '.dev-tools/general-verification-tools/verify-ui-property/run.mjs'
const DEV_ENDPOINT_REQUEST_TIMEOUT_MS = 5_000

const ACTION_POOL = [
  { name: 'open_and_close_repo_switcher', weight: 3 },
  { name: 'open_and_close_quick_search', weight: 3 },
  { name: 'fill_quick_search_query', weight: 3 },
  { name: 'press_navigation_key', weight: 3 },
  { name: 'resize_viewport', weight: 2 },
  { name: 'reload_page', weight: 1 },
]

const VIEWPORTS = [
  { width: 1024, height: 720 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 960, height: 640 },
]

const SEARCH_TOKENS = ['note', 'asset', 'demo', '烟测', 'query', 'x']
const NAV_TARGETS = ['附件', '全部笔记']

const HELP_TEXT = `界面级随机属性探索（verify-ui-property）

用法：
  node .dev-tools/general-verification-tools/verify-ui-property/run.mjs [选项]

选项：
  --seed <n>            伪随机种子，十进制整数 0..${MAX_SEED}（默认 ${DEFAULT_SEED}）
  --steps <n>           随机交互步数，1..${MAX_STEPS}（默认 ${DEFAULT_STEPS}）
  --backend-exe <path>  复用指定 ${SIDECAR_EXE_NAME}；缺省在临时隔离会话内现场编译
  -h, --help            显示本帮助
`

function parseSafeInt(raw, optionName, min, max) {
  const text = String(raw ?? '').trim()
  if (!/^(0|[1-9]\d*)$/.test(text)) {
    throw new Error(`${optionName} 需要 ${min}..${max} 的十进制整数，收到：${JSON.stringify(text)}`)
  }
  const value = Number(text)
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${optionName} 超出安全整数范围 ${min}..${max}：${text}`)
  }
  return value
}

export function parseArgs(argv) {
  const options = { seed: DEFAULT_SEED, steps: DEFAULT_STEPS, backendExe: '', help: false }
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (token === '--seed') {
      options.seed = parseSafeInt(argv[index + 1], '--seed', 0, MAX_SEED)
      index += 1
      continue
    }
    if (token === '--steps') {
      options.steps = parseSafeInt(argv[index + 1], '--steps', 1, MAX_STEPS)
      index += 1
      continue
    }
    if (token === '--backend-exe') {
      const value = String(argv[index + 1] || '').trim()
      if (!value) throw new Error('--backend-exe 需要非空路径')
      options.backendExe = value
      index += 1
      continue
    }
    if (token === '-h' || token === '--help') {
      options.help = true
      continue
    }
    throw new Error(`未知参数：${token}`)
  }
  return options
}

function buildBackend(tempDir) {
  const backendExe = path.join(tempDir, SIDECAR_EXE_NAME)
  process.stdout.write(`[verify-ui-property] 编译最新 Go 侧车到临时目录：${backendExe}\n`)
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

export function mulberry32(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pickWeightedAction(rng) {
  const total = ACTION_POOL.reduce((sum, action) => sum + action.weight, 0)
  let cursor = rng() * total
  for (const action of ACTION_POOL) {
    cursor -= action.weight
    if (cursor < 0) return action.name
  }
  return ACTION_POOL[ACTION_POOL.length - 1].name
}

function buildReproduceCommand(seed, steps) {
  return `node ${REPRODUCE_ENTRY} --seed ${seed} --steps ${steps}`
}

const INIT_ERROR_CAPTURE_SCRIPT = `
window.__hypercortexPropertyErrors = []
window.addEventListener('error', (event) => {
  window.__hypercortexPropertyErrors.push('error: ' + String(event.message || event.type))
})
window.addEventListener('unhandledrejection', (event) => {
  window.__hypercortexPropertyErrors.push('unhandledrejection: ' + String(event.reason))
})
`

const WORKSPACE_STATE_EXPRESSION = `(() => {
  const initFailDialog = Array.from(document.querySelectorAll('[role="dialog"]'))
    .find(el => (el.textContent || '').includes('初始化失败'))
  if (initFailDialog) {
    return { ready: false, initFailure: (initFailDialog.textContent || '').trim() || '初始化失败弹窗' }
  }
  const required = [
    'button[aria-label="切换仓库"]',
    'button[aria-label="搜索"]',
    'button[aria-label="附件"]',
    'button[aria-label="全部笔记"]',
  ]
  const allReady = required.every(selector => {
    const btn = document.querySelector(selector)
    if (!btn || btn.disabled) return false
    const cs = getComputedStyle(btn)
    return cs.display !== 'none' && cs.visibility !== 'hidden' && btn.getBoundingClientRect().width > 0
  })
  return { ready: allReady, initFailure: null }
})()`

function visibilityExpression(selector) {
  return `(() => {
    const nodes = Array.from(document.querySelectorAll(${JSON.stringify(selector)}))
    return nodes.some(el => {
      if (el.getAttribute('aria-hidden') === 'true' || el.closest('[aria-hidden="true"]')) return false
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') return false
      const r = el.getBoundingClientRect()
      return r.width > 0 && r.height > 0
    })
  })()`
}

async function isVisible(connection, selector) {
  return Boolean(await evaluate(connection, visibilityExpression(selector)))
}

async function waitVisible(connection, description, selector, timeoutMs = 30_000) {
  await waitForCondition(description, () => isVisible(connection, selector), {
    timeoutMs,
    intervalMs: 100,
  })
}

async function waitHidden(connection, description, selector, timeoutMs = 30_000) {
  await waitForCondition(description, async () => !(await isVisible(connection, selector)), {
    timeoutMs,
    intervalMs: 100,
  })
}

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
      return { status: response.status, cacheControl, url: endpointUrl, dataDir: endpointDataDir }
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
}

async function runVerification(options) {
  const session = createSession('hc-ui-property', { repoRoot: REPO_ROOT })
  let browser = null
  let connection = null
  let diagnostics = null
  let keepOnFailure = false
  let currentStep = null

  const report = {
    ok: false,
    suite: 'verify-ui-property',
    sessionId: session.id,
    seed: options.seed,
    steps: options.steps,
    pageUrl: null,
    dataDir: session.dataDir,
    trace: [],
    checks: [],
    consoleErrors: [],
    pageErrors: [],
    inPageErrors: [],
    screenshot: FINAL_SCREENSHOT,
    reproduceCommand: buildReproduceCommand(options.seed, options.steps),
    generatedAt: null,
    failure: null,
  }

  const check = (name, condition, detail) => {
    if (!condition) throw new Error(`断言失败：${name}${detail ? `；${detail}` : ''}`)
    report.checks.push(name)
  }

  try {
    let backendExe = options.backendExe ? path.resolve(options.backendExe) : ''
    if (backendExe) {
      if (!fs.existsSync(backendExe) || !fs.statSync(backendExe).isFile()) {
        throw new Error(`--backend-exe 指向的文件不存在：${backendExe}`)
      }
      process.stdout.write(`[verify-ui-property] 复用侧车：${backendExe}\n`)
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

    const SEARCH_INPUT = 'input[placeholder^="搜索笔记"]'
    const PAGE_OVERLAY = '[aria-label="页面浮层"]'
    const REPO_MENU = '[role="menu"]'

    const assertInvariants = async (label) => {
      const inPageErrors = await evaluate(
        connection,
        `Array.isArray(window.__hypercortexPropertyErrors) ? window.__hypercortexPropertyErrors.slice() : null`,
      )
      if (!Array.isArray(inPageErrors)) throw new Error(`${label}：页面异常监听器丢失`)
      report.inPageErrors = inPageErrors
      report.consoleErrors = diagnostics.consoleErrors.slice()
      report.pageErrors = diagnostics.pageErrors.slice()
      const uncaught = [...report.pageErrors, ...inPageErrors]
      if (report.consoleErrors.length > 0) {
        throw new Error(`${label}：console error 为 ${report.consoleErrors.length}：${JSON.stringify(report.consoleErrors.slice(0, 8))}`)
      }
      if (uncaught.length > 0) {
        throw new Error(`${label}：页面未捕获异常为 ${uncaught.length}：${JSON.stringify(uncaught.slice(0, 8))}`)
      }
      const ws = await evaluate(connection, WORKSPACE_STATE_EXPRESSION)
      if (ws?.initFailure) throw new Error(`${label}：出现初始化失败弹窗：${ws.initFailure}`)
      const rootMounted = await evaluate(
        connection,
        `(() => { const host = document.getElementById('app') || document.body; return Boolean(host) && host.childElementCount > 0 })()`,
      )
      check(`${label}：主工作区仍挂载`, rootMounted === true)
      check(`${label}：切换仓库按钮健康`, ws?.ready === true)
    }

    const settleBaseState = async () => {
      if (await isVisible(connection, SEARCH_INPUT)) {
        await pressKey(connection, 'Escape')
        await waitHidden(connection, '快速搜索关闭', SEARCH_INPUT)
      }
      if (await isVisible(connection, PAGE_OVERLAY)) {
        await pressKey(connection, 'Escape')
        await waitHidden(connection, '页面浮层关闭', PAGE_OVERLAY)
      }
      if (await isVisible(connection, REPO_MENU)) {
        await pressKey(connection, 'Escape')
        await waitHidden(connection, '仓库菜单关闭', REPO_MENU)
      }
    }

    const openQuickSearch = async () => {
      if (!(await isVisible(connection, SEARCH_INPUT))) {
        await clickSelector(connection, 'button[aria-label="搜索"]')
      }
      await waitVisible(connection, '快速搜索打开', SEARCH_INPUT)
    }

    const closeQuickSearch = async () => {
      if (await isVisible(connection, SEARCH_INPUT)) {
        await pressKey(connection, 'Escape')
        await waitHidden(connection, '快速搜索关闭', SEARCH_INPUT)
      }
    }

    const actions = {
      open_and_close_repo_switcher: async () => {
        await settleBaseState()
        await clickSelector(connection, 'button[aria-label="切换仓库"]')
        await waitVisible(connection, '仓库菜单打开', REPO_MENU)
        await pressKey(connection, 'Escape')
        await waitHidden(connection, '仓库菜单关闭', REPO_MENU)
        return { menu: 'opened_and_closed' }
      },
      open_and_close_quick_search: async () => {
        await settleBaseState()
        await openQuickSearch()
        await pressKey(connection, 'Escape')
        await waitHidden(connection, '快速搜索关闭', SEARCH_INPUT)
        return { query: '' }
      },
      fill_quick_search_query: async (rng) => {
        await settleBaseState()
        await openQuickSearch()
        const token = SEARCH_TOKENS[Math.floor(rng() * SEARCH_TOKENS.length)]
        const query = `${token}-${Math.floor(rng() * 90 + 10)}`
        await fillSelector(connection, SEARCH_INPUT, query)
        await waitForCondition(
          '快速搜索输入框接受查询',
          async () => {
            const val = await evaluate(connection, `document.querySelector(${JSON.stringify(SEARCH_INPUT)})?.value ?? ''`)
            return val === query ? val : null
          },
          { timeoutMs: 15_000, intervalMs: 100 },
        )
        await closeQuickSearch()
        return { query }
      },
      press_navigation_key: async (rng) => {
        await settleBaseState()
        const target = NAV_TARGETS[Math.floor(rng() * NAV_TARGETS.length)]
        const navSelector = `button[aria-label="${target}"]`
        await waitVisible(connection, `${target}导航按钮可见`, navSelector)
        await clickSelector(connection, navSelector)
        await waitVisible(connection, `${target}页面浮层打开`, PAGE_OVERLAY)
        await pressKey(connection, 'Escape')
        await waitHidden(connection, `${target}页面浮层关闭`, PAGE_OVERLAY)
        return { navigation: target }
      },
      resize_viewport: async (rng) => {
        await settleBaseState()
        const viewport = VIEWPORTS[Math.floor(rng() * VIEWPORTS.length)]
        await setViewport(connection, viewport.width, viewport.height)
        await waitForCondition(
          `视口切换为 ${viewport.width}x${viewport.height}`,
          async () => {
            const size = await evaluate(connection, `({ width: window.innerWidth, height: window.innerHeight })`)
            return size?.width === viewport.width && size?.height === viewport.height ? size : null
          },
          { timeoutMs: 15_000, intervalMs: 100 },
        )
        return { width: viewport.width, height: viewport.height }
      },
      reload_page: async () => {
        await settleBaseState()
        await reload(connection, { timeoutMs: 60_000 })
        await waitForWorkspaceReady(connection, '随机重载后')
        return { reloaded: true }
      },
    }

    await assertInvariants('首屏')

    const rng = mulberry32(options.seed)
    for (let step = 1; step <= options.steps; step += 1) {
      const action = pickWeightedAction(rng)
      currentStep = { step, action }
      const detail = await actions[action](rng)
      await assertInvariants(`第 ${step} 步 ${action} 后`)
      report.trace.push({ step, action, status: 'ok', detail })
      currentStep = null
    }

    const finalScreenshotPath = path.join(session.evidenceDir, FINAL_SCREENSHOT)
    const screenshotBytes = await captureScreenshot(connection, finalScreenshotPath)
    if (screenshotBytes <= SCREENSHOT_MIN_BYTES) {
      throw new Error(`终态截图缺失或过小（${screenshotBytes} 字节）：${finalScreenshotPath}`)
    }

    diagnostics.dispose()
    diagnostics = null
    connection.close()
    connection = null
    await browser.close()
    browser = null

    await session.stopAll()
    await session.assertTrackedPortsClosed()
    session.assertSentinelClean('verify-ui-property')
    session.assertWorkspaceClean('verify-ui-property')

    report.ok = true
    report.generatedAt = new Date().toISOString()
    session.writeEvidenceJson(REPORT_FILE, report)
    process.stdout.write(
      `[verify-ui-property] PASS | seed=${report.seed} | steps=${report.steps} | trace=${report.trace.length} | session=${session.id}\n`,
    )
    return 0
  } catch (error) {
    keepOnFailure = true
    const message = String(error?.message || error)
    const failedStep = currentStep ? currentStep.step : 0
    if (currentStep) {
      report.trace.push({ ...currentStep, status: 'failed', error: message })
      currentStep = null
    }
    if (connection) {
      try {
        await captureScreenshot(connection, path.join(session.evidenceDir, FAILURE_SCREENSHOT))
      } catch {
        // 截图失败不遮蔽主错误。
      }
    }
    report.ok = false
    report.failedStep = failedStep
    report.failure = message
    report.screenshot = FAILURE_SCREENSHOT
    report.reproduceCommand = buildReproduceCommand(options.seed, failedStep > 0 ? failedStep : options.steps)
    report.generatedAt = new Date().toISOString()
    const reportPath = session.writeEvidenceJson(REPORT_FILE, report)
    process.stderr.write(`[verify-ui-property] FAIL：${message}\n`)
    process.stderr.write(`[verify-ui-property] 最小复现命令：${report.reproduceCommand}\n`)
    process.stderr.write(`[verify-ui-property] 留证报告：${reportPath}\n`)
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
    process.stderr.write(`[verify-ui-property] 参数错误：${error.message}\n${HELP_TEXT}`)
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
