// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AssetEntry } from '../assetTypes'
import { AssetInfoSidebar } from './AssetInfoSidebar'

vi.hoisted(() => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

let activeRoot: Root | null = null

afterEach(() => {
  if (activeRoot) {
    act(() => activeRoot!.unmount())
    activeRoot = null
  }
  document.body.innerHTML = ''
})

function sampleAsset(overrides: Partial<AssetEntry> = {}): AssetEntry {
  return {
    relPath: 'assets/2474c8909523fee2621d26eb3957a4624ffadb517697c76528a1f02b369eb882.mp4',
    fileName: '2474c8909523fee2621d26eb3957a4624ffadb517697c76528a1f02b369eb882.mp4',
    displayName: '世界模型-飞天闪客',
    sourceName: '43686953864-1-192.mp4',
    assetId: '2474c8909523fee2621d26eb3957a4624ffadb517697c76528a1f02b369eb882',
    ext: 'mp4',
    kind: 'video',
    mime: 'video/mp4',
    size: Math.round(79.3 * 1024 * 1024),
    uploadedAtMs: Date.UTC(2026, 10, 17, 22, 51, 6),
    modifiedMs: Date.UTC(2026, 10, 17, 22, 51, 6),
    remark: '测试备注',
    tags: ['世界模型', '视频'],
    ...overrides,
  }
}

type SidebarProps = React.ComponentProps<typeof AssetInfoSidebar>

async function renderSidebar(overrides: Partial<SidebarProps> = {}): Promise<HTMLElement> {
  const container = document.createElement('div')
  document.body.appendChild(container)
  activeRoot = createRoot(container)
  const props: SidebarProps = {
    asset: sampleAsset(),
    displayName: '世界模型-飞天闪客',
    remark: '测试备注',
    tagsText: '世界模型, 视频',
    saving: false,
    dirty: false,
    onDisplayNameChange: vi.fn(),
    onRemarkChange: vi.fn(),
    onTagsTextChange: vi.fn(),
    onSave: vi.fn(),
    ...overrides,
  }
  await act(async () => {
    activeRoot!.render(React.createElement(AssetInfoSidebar, props))
  })
  const sidebar = container.querySelector<HTMLElement>('[aria-label="附件信息侧边栏"]')
  if (!sidebar) throw new Error('未找到附件信息侧边栏容器')
  return sidebar
}

function findElementByExactText(root: HTMLElement, text: string): HTMLElement {
  const match = Array.from(root.querySelectorAll<HTMLElement>('*')).find(
    el => el.children.length === 0 && el.textContent?.trim() === text,
  )
  if (!match) throw new Error(`未找到精确文本节点：${text}`)
  return match
}

function isBefore(first: Node, second: Node): boolean {
  return Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING)
}

describe('AssetInfoSidebar', () => {
  it('将「可编辑元数据」区块排在「附件信息」区块之前，并保持「来源名」归属在「附件信息」内', async () => {
    const sidebar = await renderSidebar()

    const editableHeading = findElementByExactText(sidebar, '可编辑元数据')
    const saveButton = findElementByExactText(sidebar, '保存附件信息')
    const infoHeading = findElementByExactText(sidebar, '附件信息')
    const refLabel = findElementByExactText(sidebar, '附件引用')
    const sourceLabel = findElementByExactText(sidebar, '来源名')

    expect(isBefore(editableHeading, saveButton)).toBe(true)
    expect(isBefore(saveButton, infoHeading)).toBe(true)
    expect(isBefore(infoHeading, refLabel)).toBe(true)
    expect(isBefore(refLabel, sourceLabel)).toBe(true)
  })

  it('完整渲染只读附件信息字段与回退展示', async () => {
    const asset = sampleAsset({
      sourceName: '',
      fileName: 'fallback-video.mp4',
    })
    const sidebar = await renderSidebar({ asset })

    expect(sidebar.textContent).toContain(`${asset.assetId}.${asset.ext}`)
    expect(sidebar.textContent).toContain('79.3 MB')
    expect(sidebar.textContent).toContain('video/mp4')
    expect(sidebar.textContent).toContain('fallback-video.mp4')
  })

  it('正确绑定可编辑元数据表单字段与保存按钮状态', async () => {
    const onSave = vi.fn()
    const sidebar = await renderSidebar({
      displayName: '自定义标题',
      remark: '一段备注',
      tagsText: '标签A, 标签B',
      dirty: true,
      saving: false,
      onSave,
    })

    const displayNameInput = sidebar.querySelector<HTMLInputElement>('input[aria-label="编辑附件显示名"]')
    const remarkInput = sidebar.querySelector<HTMLTextAreaElement>('textarea[aria-label="编辑附件备注"]')
    const tagsInput = sidebar.querySelector<HTMLInputElement>('input[aria-label="编辑附件标签"]')
    const saveButton = sidebar.querySelector<HTMLButtonElement>('button')

    expect(displayNameInput?.value).toBe('自定义标题')
    expect(remarkInput?.value).toBe('一段备注')
    expect(tagsInput?.value).toBe('标签A, 标签B')
    expect(saveButton?.disabled).toBe(false)

    await act(async () => {
      saveButton?.click()
    })
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('未修改或保存中时禁用保存按钮并在保存中展示状态文案', async () => {
    const cleanSidebar = await renderSidebar({ dirty: false, saving: false })
    const cleanButton = cleanSidebar.querySelector<HTMLButtonElement>('button')
    expect(cleanButton?.disabled).toBe(true)
    expect(cleanButton?.textContent?.trim()).toBe('保存附件信息')

    act(() => activeRoot!.unmount())
    activeRoot = null
    document.body.innerHTML = ''

    const savingSidebar = await renderSidebar({ dirty: true, saving: true })
    const savingButton = savingSidebar.querySelector<HTMLButtonElement>('button')
    expect(savingButton?.disabled).toBe(true)
    expect(savingButton?.textContent?.trim()).toBe('保存中...')
  })
})
