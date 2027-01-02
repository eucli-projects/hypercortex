import type * as React from 'react'

import type { NoteMeta, VaultScope } from '../core'
import type { HyperCortexGateway } from '../gateway'
import type { HyperCortexNoteResourceRef } from '../noteSchema'
import type { NoteRef } from '../noteRefs'
import type { FaceDeclaration, FaceSettingField, FaceSettingOption } from '../shared/faceDeclarations'

/**
 * 笔记面视窗协议：宿主只按类型标识挂载插件视窗，并将整个笔记主舞台
 *（顶部栏以下、信息侧栏以外的全部区域）与笔记级元信息/动作契约整体交给面插件；
 * 视窗的排版与呈现由插件自主实现，宿主不识别具体类型。
 *
 * 声明由数据半包唯一持有（后端 listFacePlugins 出口），
 * 视窗插件只登记界面实现；设置界面按声明渲染，不在插件里重复声明。
 */

export type { FaceSettingEnumField, FaceSettingField, FaceSettingNumberField, FaceSettingOption } from '../shared/faceDeclarations'

/** 面插件声明的一条快捷键动作：由界面半包持有，宿主据此统一展示、录制并透传生效键位。 */
export type FaceShortcutDeclaration = {
  id: string
  label: string
  /** 默认按键组合（与全局快捷键格式一致，如 'Tab' / 'Enter' / 'Ctrl+Enter'）；缺省表示默认留空。 */
  defaultChord?: string
}

/**
 * 宿主向面视窗开放的笔记级元信息与动作契约：
 * 状态单一事实源与副作用（保存、冲突、菜单弹窗等）留在宿主，
 * 标题、标签与笔记操作按钮的布局与呈现完全由各面自主决定。
 */
export type FaceNoteChrome = {
  /** 宿主当前是否处于编辑模式（不可编辑面虽走 ReadView，仍可借此编辑标题与标签）。 */
  editing: boolean
  saving: boolean
  dirty: boolean
  isDraft: boolean
  /** 笔记已落盘且打包目录可用（控制版本历史、局部关系图、打开目录、笔记设置等入口可用性）。 */
  packageAvailable: boolean
  /** 是否允许收藏当前笔记（非草稿且收藏夹文档已就绪）。 */
  canFavorite: boolean
  /** 当前笔记是否已被收入至少一个收藏夹（用于点亮工具栏星标）。 */
  favorited?: boolean
  /** 本地未保存改动与外部改动冲突。 */
  conflict: boolean
  /** 右侧笔记信息侧栏是否展开。 */
  infoSidebarVisible: boolean
  /** 供滚动型面绑定的外层滚动容器引用（接入笔记滚动位置记忆）。 */
  bodyScrollRef?: React.Ref<HTMLDivElement>

  // ---- 笔记级元信息 ----
  title: string
  fallbackTitle: string
  onTitleChange: (next: string) => void
  tags: readonly string[]
  tagInput: string
  onTagInputChange: (next: string) => void
  onAddTag: () => void
  onRemoveTag: (tag: string) => void

  // ---- 笔记级动作 ----
  onToggleMode: () => void
  onSave: () => void
  onSaveAllFaces: () => void
  onDiscard: () => void
  onOpenConflict: () => void
  onOpenVersionHistory: () => void
  onOpenLocalGraph: () => void
  /** 打开收藏夹选择弹窗，将当前笔记收藏到指定收藏夹或调整所属收藏夹。 */
  onOpenFavorites: () => void
  /** 锚定到面内「更多操作」按钮，唤出宿主权威文件菜单（打开目录、笔记设置、删除等）。 */
  onOpenMoreMenu: (anchor: HTMLElement) => void
  onCopyNoteRef: () => void
  onToggleInfoSidebar: () => void
}

/** 宿主向面视窗提供的通用设施与上下文。 */
export type FaceViewContext = {
  gateway: HyperCortexGateway
  scope: VaultScope
  noteIndexMap: Record<string, { title: string; faceIds?: string[] }>
  /** 按笔记标识取元信息（引用跳转前的存在性判断）。 */
  getNoteMeta: (noteId: string) => NoteMeta | undefined
  /** 打开引用目标（可带目标面）。 */
  onOpenNote: (note: NoteMeta, faceId?: string) => void
  /** 媒体播放状态上报。 */
  onPlayingChange?: (playing: boolean) => void
  /** 上传粘贴附件，返回资产描述（占位符语法由面自己决定）。 */
  uploadFiles: (files: File[]) => Promise<HyperCortexNoteResourceRef[]>
  /** 把新上传的资产登记进当前笔记的资源清单。 */
  onResourcesAdded: (resources: HyperCortexNoteResourceRef[]) => void
  /** 当前面的生效设置（宿主按「笔记级 > 全局级 > 声明默认」解析后交给视窗）。 */
  settings: Record<string, unknown>
  /** 当前面的笔记级原始覆盖值（用于标识是否覆盖了全局）。 */
  noteSettings: Record<string, unknown>
  /** 当前类型的全局设置原始值。 */
  globalSettings: Record<string, unknown>
  /** 当前面的生效快捷键映射（宿主按「用户配置 > 插件默认」解析后交给视窗，空串表示已清空禁用）。 */
  shortcuts: Record<string, string>
  /** 写回当前面的笔记级设置补丁（null 清除键）；笔记尚未保存时不可用。 */
  updateSettings?: (patch: Record<string, unknown | null>) => Promise<void>
}

/** 阅读态视窗输入。交互会话中传入 note 契约以接管整块主舞台；只读预览场景省略 note。 */
export type FaceReadViewProps = {
  content: string
  visible: boolean
  viewState: Record<string, unknown>
  onViewStateChange: (patch: Record<string, unknown>) => void
  context: FaceViewContext
  note?: FaceNoteChrome
}

/** 编辑态视窗输入。 */
export type FaceEditViewProps = FaceReadViewProps & {
  onChange: (next: string) => void
  viewState: Record<string, unknown>
  onViewStateChange: (patch: Record<string, unknown>) => void
}

/** 静态内容预览输入：宿主在版本历史等只读场景按类型挂载。 */
export type FaceContentPreviewProps = {
  content: string
}

/** 差异对比视窗输入：供外部冲突解决与版本历史对比等宿主场景统一挂载。 */
export type FaceDiffViewProps = {
  beforeContent: string
  afterContent: string
  /** 顶部对比摘要说明（如「相对改前原文」或「较上一版本」）。 */
  caption?: string
  /** 两者内容无差异时的状态标签。 */
  unchangedLabel?: string
  /** 紧凑内嵌呈现（例如嵌套在条目卡片内）。 */
  compact?: boolean
}

/**
 * 面内容存储：面内容的唯一持有者（由插件实现）。
 * 可编辑面用它承载未保存草稿，只读面用它承载静态内容；宿主只取内容与脏标记，不持久化内容本身。
 */
export type FaceContentStore = {
  getContent: () => string
  setContent: (next: string) => void
  subscribe: (listener: () => void) => () => void
  /** 保存/放弃后把当前内容与已保存基线对齐。 */
  reset: (content: string) => void
  /** 是否存在未保存改动；只读面恒为 false。 */
  isDirty: () => boolean
}

/** 面视窗插件：一个类型标识的界面半包。面自主接管主舞台并呈现笔记标题、标签与动作。 */
export type FaceViewPlugin = {
  kind: string
  /** 视窗即时状态的协议默认值（宿主在重置时使用）。 */
  defaultViewState: Record<string, unknown>
  ReadView: React.ComponentType<FaceReadViewProps>
  EditView?: React.ComponentType<FaceEditViewProps>
  /** 为面创建内容存储（所有面必交）：面视窗渲染与宿主保存共用同一份内容；
   *  可编辑面的未保存改动通过脏标记上报，只读面恒不脏。
   *  savedContent 为已保存基线（会话迁移时用于保留未保存状态），缺省等于当前内容。 */
  createContentStore: (input: { faceId: string; initialContent: string; savedContent?: string }) => FaceContentStore
  /** 只读内容预览（版本历史等宿主场景）；缺省时宿主按纯文本展示内容。 */
  ContentPreview?: React.ComponentType<FaceContentPreviewProps>
  /** 差异对比视窗（外部冲突双栏对比与版本历史 Diff 共用）；源码类面可直接复用平台 TextDiffView。 */
  DiffView?: React.ComponentType<FaceDiffViewProps>
  /** Diff 视窗布局形态：document 为自然纵向文档流（默认），canvas 为占满容器的交互画布（如思维导图）。 */
  diffLayout?: 'document' | 'canvas'
  /** 从面内容提取系统引用（面自己的语言规则，如代码区域屏蔽）；缺省表示该面不产出引用。 */
  extractRefs?: (content: string) => NoteRef[]
  /** 面专属快捷键声明清单：宿主按此自动渲染设置项与顶部提示，并把生效键位回传给视窗。 */
  shortcuts?: readonly FaceShortcutDeclaration[]
}

const registry = new Map<string, FaceViewPlugin>()

function validateFaceShortcutsDeclaration(kind: string, shortcuts: readonly FaceShortcutDeclaration[] | undefined): void {
  if (shortcuts === undefined) return
  if (!Array.isArray(shortcuts)) throw new Error(`面视窗插件快捷键声明必须为数组：${kind}`)
  const seenIds = new Set<string>()
  for (const item of shortcuts) {
    const id = String(item?.id || '').trim()
    if (!id) throw new Error(`面视窗插件快捷键缺少标识：${kind}`)
    if (seenIds.has(id)) throw new Error(`面视窗插件快捷键标识重复：${kind}.${id}`)
    seenIds.add(id)
    if (!String(item?.label || '').trim()) throw new Error(`面视窗插件快捷键缺少名称：${kind}.${id}`)
    if (item.defaultChord !== undefined && typeof item.defaultChord !== 'string') {
      throw new Error(`面视窗插件快捷键默认值必须为字符串：${kind}.${id}`)
    }
  }
}

/** 装配期注册视窗插件；结构不完整或类型重复直接快速失败。 */
export function registerFaceViewPlugin(plugin: FaceViewPlugin): void {
  const kind = String(plugin.kind || '').trim()
  if (!kind) throw new Error('面视窗插件缺少类型标识')
  if (!plugin.ReadView) throw new Error(`面视窗插件缺少阅读态视窗：${kind}`)
  if (typeof plugin.createContentStore !== 'function') throw new Error(`面视窗插件缺少内容存储：${kind}`)
  validateFaceShortcutsDeclaration(kind, plugin.shortcuts)
  if (registry.has(kind)) throw new Error(`面视窗插件重复注册：${kind}`)
  registry.set(kind, plugin)
}

/** 按类型标识取视窗插件。 */
export function getFaceViewPlugin(kind: string): FaceViewPlugin | null {
  return registry.get(String(kind || '').trim()) || null
}

/** 全部已注册视窗插件。 */
export function listFaceViewPlugins(): FaceViewPlugin[] {
  return Array.from(registry.values())
}

/** 前端支持的协议版本；后端声明与视窗注册必须与本版本一致。 */
const SUPPORTED_PROTOCOL_VERSION = 1

/**
 * 声明与视窗实现的一致性校验（声明写入运行时仓库时执行，快速失败）：
 * 校验协议版本、能力字段类型、设置清单形态，以及声明类型与视窗实现的一致性。
 * 任何不合法直接启动报错，不做静默降级。
 */
export function validateFaceViewPluginsAgainstDeclarations(declarations: readonly FaceDeclaration[]): void {
  if (!Array.isArray(declarations) || declarations.length === 0) {
    throw new Error('面声明清单为空')
  }
  const seen = new Set<string>()
  for (const declaration of declarations) {
    const kind = String(declaration.kind || '').trim()
    if (!kind) throw new Error('面声明缺少类型标识')
    if (seen.has(kind)) throw new Error(`面声明类型标识重复：${kind}`)
    if (declaration.protocolVersion !== SUPPORTED_PROTOCOL_VERSION) {
      throw new Error(`面声明协议版本不匹配：${kind} 为 ${declaration.protocolVersion}，需要 ${SUPPORTED_PROTOCOL_VERSION}`)
    }
    validateFaceCapabilities(kind, declaration.capabilities)
    validateFaceSettingsDeclaration(kind, declaration.settings)
    seen.add(kind)
    const plugin = getFaceViewPlugin(kind)
    if (!plugin) throw new Error(`面视窗缺失：${kind}`)
    if (declaration.capabilities.editable && !plugin.EditView) {
      throw new Error(`可编辑面缺少编辑态视窗：${kind}`)
    }
    // previewable 属于协议保留字段（暂不消费）：允许无内容预览视窗，宿主按纯文本兜底展示。
  }
}

const CAPABILITY_KEYS = ['editable', 'searchable', 'previewable', 'creatable', 'deletable'] as const

function validateFaceCapabilities(kind: string, capabilities: FaceDeclaration['capabilities']): void {
  if (!capabilities || typeof capabilities !== 'object') {
    throw new Error(`面声明缺少能力画像：${kind}`)
  }
  for (const key of CAPABILITY_KEYS) {
    if (typeof capabilities[key] !== 'boolean') {
      throw new Error(`面声明的能力字段非法：${kind}.${key}`)
    }
  }
}

function validateFaceSettingsDeclaration(kind: string, settings: readonly FaceSettingField[]): void {
  if (!Array.isArray(settings)) throw new Error(`面声明缺少设置清单：${kind}`)
  const seenKeys = new Set<string>()
  for (const field of settings) {
    const key = String(field?.key || '').trim()
    if (!key) throw new Error(`面声明的设置项缺少键：${kind}`)
    if (seenKeys.has(key)) throw new Error(`面声明的设置项键重复：${kind}.${key}`)
    seenKeys.add(key)
    if (!String(field.label || '').trim()) throw new Error(`面声明的设置项缺少名称：${kind}.${key}`)
    if (field.kind === 'enum') {
      const options: FaceSettingOption[] = Array.isArray(field.options) ? field.options : []
      if (options.length === 0) {
        throw new Error(`面声明的枚举设置项缺少选项：${kind}.${key}`)
      }
      if (!options.some(option => option.value === field.default)) {
        throw new Error(`面声明的枚举设置项默认值不在选项中：${kind}.${key}`)
      }
      continue
    }
    if (field.kind === 'number') {
      const rangeValid = typeof field.min === 'number' && typeof field.max === 'number' && typeof field.step === 'number' && field.min < field.max && field.step > 0
      if (!rangeValid) throw new Error(`面声明的数值设置项范围非法：${kind}.${key}`)
      if (typeof field.default !== 'number' || field.default < field.min || field.default > field.max) {
        throw new Error(`面声明的数值设置项默认值越界：${kind}.${key}`)
      }
      continue
    }
    throw new Error(`面声明的设置项形态未知：${kind}.${key}`)
  }
}
