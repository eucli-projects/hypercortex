// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

vi.hoisted(() => {
  if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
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
})

import { getColorPreset } from '../../ui/colorPresets'
import { MindmapSkinImportDialog } from './MindmapSkinImportDialog'
import {
  MINDMAP_SKIN_IMPORT_TEMPLATE_JSON,
  validateAndParseCustomMindmapSkin,
  type CustomMindmapSkinRecordV1,
} from './mindmapSkinImport'

beforeAll(() => {
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
})

let activeRoot: Root | null = null
let host: HTMLDivElement | null = null

afterEach(() => {
  if (activeRoot) {
    act(() => activeRoot!.unmount())
    activeRoot = null
  }
  host?.remove()
  host = null
})

function setInputValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!
  setter.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('MindmapSkinImportDialog 外部 JSON 导入与双重校验交互', () => {
  it('支持粘贴 JSON + 独立「校验」按钮展示错误或实时预览，且点击「导入并应用」自动强制校验', () => {
    host = document.createElement('div')
    document.body.appendChild(host)
    const onImport = vi.fn()
    const onClose = vi.fn()
    const root = createRoot(host)
    activeRoot = root

    act(() => {
      root.render(
        React.createElement(MindmapSkinImportDialog, {
          open: true,
          activeTheme: 'default',
          colorPreset: getColorPreset('claude-paper'),
          existingSkins: [],
          onImport,
          onClose,
        }),
      )
    })

    const validateBtn = document.querySelector<HTMLButtonElement>('button[data-skin-import-validate="1"]')!
    const importBtn = document.querySelector<HTMLButtonElement>('button[data-skin-import-submit="1"]')!
    const jsonInput = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="皮肤 JSON 内容"]')!
    const nameInput = document.querySelector<HTMLInputElement>('input[aria-label="皮肤名称"]')!
    expect(validateBtn).not.toBeNull()
    expect(importBtn).not.toBeNull()

    // 1. 空输入直接点「校验」 -> 显示错误且不触发导入
    act(() => {
      validateBtn.click()
    })
    expect(document.querySelector('[data-skin-import-errors="1"]')).not.toBeNull()
    expect(onImport).not.toHaveBeenCalled()

    // 2. 粘贴含渐变色的非法 JSON，不点「校验」直接点「导入并应用」 -> 自动触发校验并拦截导入
    const badGrad = JSON.parse(MINDMAP_SKIN_IMPORT_TEMPLATE_JSON)
    badGrad.root.gradientStyle = true
    act(() => {
      setInputValue(jsonInput, JSON.stringify(badGrad))
    })
    act(() => {
      importBtn.click()
    })
    expect(onImport).not.toHaveBeenCalled()
    const errBox = document.querySelector('[data-skin-import-errors="1"]')
    expect(errBox?.textContent).toContain('渐变')

    // 3. 粘贴合法 JSON + 填写自定义名称，点击「校验」 -> 展示通过态与无渐变微缩预览
    act(() => {
      setInputValue(jsonInput, MINDMAP_SKIN_IMPORT_TEMPLATE_JSON)
      setInputValue(nameInput, '松烟晴纸')
    })
    act(() => {
      validateBtn.click()
    })
    expect(document.querySelector('[data-skin-import-errors="1"]')).toBeNull()
    const preview = document.querySelector('[data-skin-import-preview="1"]')
    expect(preview).not.toBeNull()
    expect(preview?.querySelector('svg')).not.toBeNull()
    expect(preview?.querySelectorAll('linearGradient, radialGradient').length).toBe(0)

    // 4. 校验通过后再次把 JSON 改坏，直接点「导入并应用」 -> 必须重新校验并阻断导入！
    act(() => {
      setInputValue(jsonInput, '{ broken after validate')
    })
    act(() => {
      importBtn.click()
    })
    expect(onImport).not.toHaveBeenCalled()
    expect(document.querySelector('[data-skin-import-errors="1"]')).not.toBeNull()

    // 5. 恢复合法 JSON，不点「校验」直接点「导入并应用」 -> 自动校验通过并回调 onImport
    act(() => {
      setInputValue(jsonInput, MINDMAP_SKIN_IMPORT_TEMPLATE_JSON)
    })
    act(() => {
      importBtn.click()
    })
    expect(onImport).toHaveBeenCalledTimes(1)
    const imported = onImport.mock.calls[0][0] as CustomMindmapSkinRecordV1
    expect(imported.label).toBe('松烟晴纸')
    expect(imported.id.startsWith('custom:')).toBe(true)
  })

  it('支持选择本地 .json 文件读取并自动校验，并完整处理同名冲突与勾选覆盖', async () => {
    const baseParsed = validateAndParseCustomMindmapSkin({
      rawJson: MINDMAP_SKIN_IMPORT_TEMPLATE_JSON,
      nameOverride: '青瓷雅韵',
    })
    if (!baseParsed.ok) throw new Error('template invalid')
    const existing: CustomMindmapSkinRecordV1 = { ...baseParsed.record, id: 'custom:fixed-id-01' }

    host = document.createElement('div')
    document.body.appendChild(host)
    const onImport = vi.fn()
    const root = createRoot(host)
    activeRoot = root

    act(() => {
      root.render(
        React.createElement(MindmapSkinImportDialog, {
          open: true,
          activeTheme: 'default',
          colorPreset: getColorPreset('claude-paper'),
          existingSkins: [existing],
          onImport,
          onClose: vi.fn(),
        }),
      )
    })

    const fileInput = document.querySelector<HTMLInputElement>('input[type="file"][data-skin-import-file="1"]')!
    expect(fileInput).not.toBeNull()

    const file = new File([MINDMAP_SKIN_IMPORT_TEMPLATE_JSON], 'celadon-skin.json', { type: 'application/json' })
    Object.defineProperty(file, 'text', { value: async () => MINDMAP_SKIN_IMPORT_TEMPLATE_JSON })

    await act(async () => {
      Object.defineProperty(fileInput, 'files', { value: [file], configurable: true })
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
      await Promise.resolve()
      await Promise.resolve()
    })

    const jsonInput = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="皮肤 JSON 内容"]')!
    expect(jsonInput.value).toContain('青瓷雅韵')
    // 选完文件即自动校验，命中同名冲突提示并展示覆盖选项
    expect(document.querySelector('[data-skin-import-errors="1"]')?.textContent).toContain('已存在')

    const importBtn = document.querySelector<HTMLButtonElement>('button[data-skin-import-submit="1"]')!
    act(() => {
      importBtn.click()
    })
    expect(onImport).not.toHaveBeenCalled()

    // 勾选「覆盖同名皮肤」后点击导入 -> 复用既有 id 成功覆盖
    const overwriteCheckbox = document.querySelector<HTMLInputElement>('input[data-skin-import-overwrite="1"]')!
    expect(overwriteCheckbox).not.toBeNull()
    act(() => {
      overwriteCheckbox.click()
    })
    act(() => {
      importBtn.click()
    })
    expect(onImport).toHaveBeenCalledTimes(1)
    expect((onImport.mock.calls[0][0] as CustomMindmapSkinRecordV1).id).toBe('custom:fixed-id-01')
  })
})
