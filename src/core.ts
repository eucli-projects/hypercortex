import type { CustomMindmapSkinRecordV1 } from './facePlugins/mindmap/mindmapSkinImport'
import type { VideoSpeedPresetV1 } from './videoPlayer/speedPresets'
import type { HyperCortexShortcutBindingsV1 } from './shortcuts'
import type { HyperCortexColorPresetIdV1 } from './colorPresetIds'
import type { PageDisplayModesV1 } from './pageDisplay'
import type { HyperCortexGraphSettingsV1 } from './graphSettings'
import type { EntityIcon } from './entityIcon'
export { ACCEPTED_FILE_EXTENSIONS, extFromMime, kindFromMime, mimeFromExt } from './assetFileTypes'
export type { HyperCortexColorPresetIdV1 } from './colorPresetIds'

export type VaultScope = 'library' | 'data'

export type Api = {
  __meta?: { runtime?: 'ui' | 'background' }
  host?: { back?: () => Promise<void> | void }
  ui: {
    showToast: (message: string) => Promise<void> | void
    back?: () => Promise<void> | void
    startDragging?: () => Promise<void> | void
  }
  clipboard: {
    writeText: (text: string) => Promise<void>
  }
  files: {
    getLibraryDir: () => Promise<string>
    pickLibraryDir: () => Promise<string | null>
    openDir: (dir: string) => Promise<void>
    listDir: (req: { scope: VaultScope; dir?: string | null }) => Promise<
      { name: string; isDirectory: boolean; isFile: boolean; size: number; modifiedMs: number }[]
    >
    readText: (req: { scope: VaultScope; path: string }) => Promise<string>
    writeText: (req: { scope: VaultScope; path: string; text: string; overwrite?: boolean | null }) => Promise<string>
    rename: (req: { scope: VaultScope; from: string; to: string; overwrite?: boolean | null }) => Promise<void>
    delete: (req: { scope: VaultScope; path: string }) => Promise<void>
    deleteTree: (req: { scope: VaultScope; path: string }) => Promise<void>
  }
}

export type NoteMeta = {
  id: string
  title: string
  description: string
  dir: string
  createdAtMs: number
  updatedAtMs: number
  icon?: EntityIcon
}

export type HyperCortexIndexV1 = {
  version: 1
  notes: Record<string, NoteMeta>
}

export const ASSETS_DIR = 'Assets'

export type HyperCortexTabGroupV1 = {
  id: string
  title: string
  color: string
  collapsed?: boolean
}

export type HyperCortexSidebarItemV1 =
  | { type: 'tab'; tabKey: string }
  | {
      type: 'group'
      id: string
      title: string
      color: string
      collapsed?: boolean
      tabKeys: string[]
    }

export type HyperCortexWorkspaceV1 = {
  id: string
  title: string
  sidebarItems: HyperCortexSidebarItemV1[]
  tabGroups: HyperCortexTabGroupV1[]
  openTabKeys: string[]
  tabGroupByTabKey: Record<string, string>
  activeTabKey: string
}

export type HyperCortexHtmlFaceDisplayModeV1 = 'natural' | 'fit-window' | 'fixed-fit'
export type HyperCortexSidebarSortModeV1 = 'precision' | 'sortable'

// 收藏夹导航栏的浏览位置：当前所在层级路径 + 后退/前进历史栈（每条记录为一次访问的层级路径），随仓库持久化。
// 当前收藏夹标识由 currentPath 末尾派生，层级面包屑与浏览历史各自独立、互不污染。
export type HyperCortexFavoritesNavV1 = {
  currentPath: string[]
  back: string[][]
  forward: string[][]
}

// 应用设置身份：只描述「这个 App 怎么用」，全局唯一，所有仓库共用。
export type HyperCortexAppSettingsV1 = {
  version: 1
  allNotesLayout?: 'list' | 'grid' | 'icon'
  indexPageLayout?: 'list' | 'grid' | 'icon'
  tabsCollapsed?: boolean
  tabsMode?: 'manual' | 'hover'
  // 左侧「已打开笔记」栏的展开宽度（可拖拽调整，左右各自独立）。
  tabsSidebarWidth?: number
  // 收藏夹导航栏的展开形态（与左侧「已打开笔记」栏各自独立）。
  favoritesSidebarCollapsed?: boolean
  favoritesSidebarMode?: 'manual' | 'hover'
  // 右侧「收藏夹导航」栏的展开宽度（可拖拽调整，左右各自独立）。
  favoritesSidebarWidth?: number
  sidebarSortMode?: HyperCortexSidebarSortModeV1
  shortcuts?: HyperCortexShortcutBindingsV1
  // When enabled, a "?" button appears in the top bar to show configured shortcuts.
  shortcutHintsEnabled?: boolean
  // 面插件全局设置统一容器：类型标识 → 字段键 → 值（旧 HTML 面全局字段由后端数据升级一次性搬入）。
  facePluginSettings?: Record<string, Record<string, unknown>>
  // 面插件快捷键覆盖容器：类型标识 → 动作标识 → 按键组合（空串表示显式禁用，缺键沿用插件默认）。
  facePluginShortcuts?: Record<string, Record<string, string>>
  // 面类型的全局顺序；新笔记默认创建的面按此顺序排列。
  faceKindOrder?: string[]
  // 新建笔记时默认创建的面类型（多选，空数组表示无面）。
  defaultFaceKinds?: string[]
  colorPresetId?: HyperCortexColorPresetIdV1
  pageDisplayModes?: PageDisplayModesV1
  // 全局关系图的布局与外观设置（斥力、紧凑度、节点半径上下限、连线粗细、箭头显示）。
  graphSettings?: HyperCortexGraphSettingsV1
  trashEnabled?: boolean
  trashAutoDeleteDays?: number
  // 上次使用的仓库标识（应用行为状态，不随仓库切换变化）。
  activeRepoId?: string
  // 仓库现场常驻上限：打开过的仓库各保留一份常驻现场，超过上限回收最久未使用的。
  repoCacheLimit?: number
  // 用户通过外部 JSON 导入的全局自定义思维导图外观皮肤（跨仓库通用，纯色无渐变）。
  mindmapCustomSkins?: CustomMindmapSkinRecordV1[]
  // 视频播放器自定义倍速预设与往返切换快捷键（全局跨仓库通用）。
  videoSpeedPresets?: VideoSpeedPresetV1[]
}

// 笔记仓库数据身份：指向具体笔记/附件内容的工作状态，随仓库走。
export type HyperCortexRepoStateV1 = {
  version: 1
  sidebarItems?: HyperCortexSidebarItemV1[]
  openTabKeys?: string[]
  tabGroupByTabKey?: Record<string, string>
  activeTabKey?: string
  tabGroups?: HyperCortexTabGroupV1[]
  workspaces?: HyperCortexWorkspaceV1[]
  activeWorkspaceId?: string
  currentFolderId?: string
  // 收藏夹导航栏的浏览位置（随仓库持久化，独立于主界面收藏夹页）。
  favoritesNav?: HyperCortexFavoritesNavV1
  // 侧边栏列表的滚动浏览位置：工作区标识 → 像素值（随仓库持久化）。
  sidebarScrollTops?: Record<string, number>
  // 收藏夹导航栏列表的滚动浏览位置：收藏夹标识 → 像素值（随仓库持久化）。
  favoritesScrollTops?: Record<string, number>
}

export function monthFolder(now = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}
