// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  if (typeof window !== 'undefined' && !window.matchMedia) {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia
  }
  if (typeof globalThis.ResizeObserver === 'undefined') {
    ;(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  }
})

import { DEFAULT_PAGE_DISPLAY_MODES } from '../pageDisplay'
import { DEFAULT_SHORTCUT_BINDINGS } from '../shortcuts'
import { SettingsPage, type SettingsPageProps } from './SettingsPage'

let activeRoot: Root | null = null
let activeHost: HTMLDivElement | null = null

afterEach(() => {
  if (activeRoot) {
    act(() => {
      activeRoot!.unmount()
    })
    activeRoot = null
  }
  activeHost?.remove()
  activeHost = null
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

function makeProps(overrides: Partial<SettingsPageProps> = {}): SettingsPageProps {
  return {
    dataDirStatus: null,
    onRefreshDataDirStatus: vi.fn(),
    onPickDataDir: vi.fn(async () => null),
    onImportLegacyData: vi.fn(async () => null),
    shortcutHintsEnabled: true,
    onShortcutHintsEnabledChange: vi.fn(),
    shortcutBindings: DEFAULT_SHORTCUT_BINDINGS,
    onShortcutBindingsChange: vi.fn(),
    onShortcutRecordingChange: vi.fn(),
    sidebarSortMode: 'precision',
    onSidebarSortModeChange: vi.fn(),
    trashEnabled: true,
    trashAutoDeleteDays: 30,
    onTrashEnabledChange: vi.fn(),
    onTrashAutoDeleteDaysChange: vi.fn(),
    onOpenTrash: vi.fn(),
    facePluginSettings: {},
    onFacePluginSettingChange: vi.fn(),
    colorPresetId: 'claude-paper',
    onColorPresetChange: vi.fn(),
    pageDisplayModes: DEFAULT_PAGE_DISPLAY_MODES,
    onPageDisplayModeChange: vi.fn(),
    repoCacheLimit: 6,
    onRepoCacheLimitChange: vi.fn(),
    faceKindOrder: ['markdown', 'mindmap', 'html', 'list'],
    onFaceKindOrderChange: vi.fn(),
    defaultFaceKinds: ['markdown'],
    onDefaultFaceKindsChange: vi.fn(),
    repos: [],
    activeRepoId: 'r1',
    onRenameRepo: vi.fn(),
    onDeleteRepo: vi.fn(),
    onOpenRepoTrash: vi.fn(),
    access: {
      status: vi.fn(async () => ({ enabled: false, running: false, listen: '', tokens: [] })),
      setEnabled: vi.fn(async () => ({ enabled: false, running: false, listen: '', tokens: [] })),
      createToken: vi.fn(async () => ({ token: '', entry: { id: 't1', name: '', createdAtMs: 0, lastUsedAtMs: 0, revoked: false, scope: 'all', repoIds: [] } })),
      revokeToken: vi.fn(async () => {}),
    } as unknown as SettingsPageProps['access'],
    onCopyAccessKey: vi.fn(),
    ...overrides,
  }
}

function renderSettings(overrides: Partial<SettingsPageProps> = {}) {
  activeHost = document.createElement('div')
  document.body.appendChild(activeHost)
  activeRoot = createRoot(activeHost)
  act(() => {
    activeRoot!.render(<SettingsPage {...makeProps(overrides)} />)
  })
}

describe('SettingsPage 居中布局与自适应顶部切换栏契约', () => {
  it('主体内容区水平居中铺展，顶部切换栏居中且按选项内容紧致包裹不留空洞', () => {
    renderSettings()

    const pageRoot = document.querySelector<HTMLElement>('[data-settings-page-root="1"]')
    expect(pageRoot).not.toBeNull()
    const rootStyle = window.getComputedStyle(pageRoot!)
    expect(rootStyle.marginLeft).toBe('auto')
    expect(rootStyle.marginRight).toBe('auto')
    expect(rootStyle.width).toBe('100%')
    expect(rootStyle.maxWidth).toBe('760px')
    expect(rootStyle.minWidth).toBe('0px')

    const panels = Array.from(document.querySelectorAll<HTMLElement>('[role="tabpanel"]'))
    expect(panels.length).toBe(5)
    for (const panel of panels) {
      const ps = window.getComputedStyle(panel)
      expect(ps.width).toBe('100%')
      expect(ps.minWidth).toBe('0px')
    }

    const tabsShell = document.querySelector<HTMLElement>('[data-settings-tabs-shell="1"]')
    expect(tabsShell).not.toBeNull()
    const shellStyle = window.getComputedStyle(tabsShell!)
    expect(shellStyle.display).toBe('flex')
    expect(shellStyle.justifyContent).toBe('center')

    const tabsEl = document.querySelector<HTMLElement>('[data-settings-category-tabs="1"]')
    expect(tabsEl).not.toBeNull()
    const tabsStyle = window.getComputedStyle(tabsEl!)
    expect(tabsStyle.width).toBe('fit-content')
    expect(tabsStyle.maxWidth).toBe('100%')
  })

  it('可正常切换各设置分类面板并渲染对应内容', () => {
    renderSettings()

    const actionsTab = document.getElementById('hypercortex-settings-tab-actions')!
    expect(actionsTab).not.toBeNull()
    act(() => {
      actionsTab.click()
    })
    expect(document.getElementById('hypercortex-settings-tabpanel-actions')?.hidden).toBe(false)
    expect(document.body.textContent).toContain('快捷键提示')

    const displayTab = document.getElementById('hypercortex-settings-tab-display')!
    act(() => {
      displayTab.click()
    })
    expect(document.getElementById('hypercortex-settings-tabpanel-display')?.hidden).toBe(false)
  })
})
