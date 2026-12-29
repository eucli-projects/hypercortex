import type { FaceDeclaration } from '../shared/faceDeclarations'
import { listFaceViewPlugins, type FaceShortcutDeclaration } from './protocol'

/**
 * 面插件快捷键的通用归一化、解析与展示汇总：
 * 宿主只消费插件声明的动作清单，不识别具体面类型；
 * 覆盖容器里「键缺失」表示沿用插件默认，「值为空串 ''」表示用户显式清空禁用。
 */

export type FacePluginShortcutsMap = Record<string, Record<string, string>>

export type ResolvedFaceShortcutItem = {
  id: string
  label: string
  defaultChord: string
  chord: string
  customized: boolean
}

export type FaceShortcutGroup = {
  kind: string
  label: string
  items: ResolvedFaceShortcutItem[]
}

function defaultChordOf(item: FaceShortcutDeclaration): string {
  return String(item.defaultChord || '').trim()
}

/** 归一化面插件快捷键覆盖容器：仅保留合法字符串键值（保留显式空串 ''）。 */
export function normalizeFacePluginShortcutsContainer(raw: unknown): FacePluginShortcutsMap {
  const out: FacePluginShortcutsMap = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [rawKind, value] of Object.entries(raw as Record<string, unknown>)) {
    const kind = String(rawKind || '').trim()
    if (!kind || !value || typeof value !== 'object' || Array.isArray(value)) continue
    const entries: Record<string, string> = {}
    let hasEntry = false
    for (const [rawId, rawChord] of Object.entries(value as Record<string, unknown>)) {
      const id = String(rawId || '').trim()
      if (!id || typeof rawChord !== 'string') continue
      entries[id] = rawChord.trim()
      hasEntry = true
    }
    if (hasEntry) out[kind] = entries
  }
  return out
}

/** 解析一组面快捷键声明的生效键位（用户覆盖 > 插件默认；显式空串视为禁用）。 */
export function resolveFaceShortcutBindings(
  declarations: readonly FaceShortcutDeclaration[] | undefined,
  overrides?: Record<string, string> | null,
): Record<string, string> {
  const out: Record<string, string> = {}
  if (!declarations?.length) return out
  const hasOverrideMap = !!overrides && typeof overrides === 'object' && !Array.isArray(overrides)
  for (const item of declarations) {
    if (hasOverrideMap && Object.prototype.hasOwnProperty.call(overrides, item.id) && typeof overrides[item.id] === 'string') {
      out[item.id] = overrides[item.id].trim()
    } else {
      out[item.id] = defaultChordOf(item)
    }
  }
  return out
}

/** 判断某条面快捷键当前生效键位是否偏离插件声明的默认值。 */
export function isFaceShortcutCustomized(item: FaceShortcutDeclaration, effectiveChord: string): boolean {
  return String(effectiveChord || '').trim() !== defaultChordOf(item)
}

/**
 * 写回单条面快捷键覆盖：
 * - nextChord 为 undefined 或与默认值一致时，删除覆盖键（并清理空面桶），保持配置精简；
 * - 其余情况（含对有默认值的动作显式传入空串 ''）持久化为覆盖项。
 */
export function updateFacePluginShortcutOverride(
  container: FacePluginShortcutsMap,
  kind: string,
  id: string,
  nextChord: string | undefined,
  defaultChord?: string,
): FacePluginShortcutsMap {
  const faceKind = String(kind || '').trim()
  const shortcutId = String(id || '').trim()
  if (!faceKind || !shortcutId) return container

  const normalizedDefault = String(defaultChord || '').trim()
  const shouldRemove = nextChord === undefined || nextChord.trim() === normalizedDefault

  const currentFaceMap = container[faceKind] ? { ...container[faceKind] } : {}
  if (shouldRemove) {
    delete currentFaceMap[shortcutId]
  } else {
    currentFaceMap[shortcutId] = nextChord.trim()
  }

  const next: FacePluginShortcutsMap = { ...container }
  if (Object.keys(currentFaceMap).length === 0) {
    delete next[faceKind]
  } else {
    next[faceKind] = currentFaceMap
  }
  return next
}

/** 汇总所有声明了快捷键的面插件分组（优先按后端声明顺序排列，展示名取声明名）。 */
export function listDeclaredFaceShortcutGroups(
  declarations: readonly FaceDeclaration[],
  overrides?: FacePluginShortcutsMap | null,
): FaceShortcutGroup[] {
  const labelByKind = new Map<string, string>()
  const orderByKind = new Map<string, number>()
  declarations.forEach((decl, index) => {
    labelByKind.set(decl.kind, decl.label || decl.kind)
    orderByKind.set(decl.kind, index)
  })

  const plugins = listFaceViewPlugins()
    .filter(plugin => Array.isArray(plugin.shortcuts) && plugin.shortcuts.length > 0)
    .sort((a, b) => {
      const orderA = orderByKind.get(a.kind) ?? Number.MAX_SAFE_INTEGER
      const orderB = orderByKind.get(b.kind) ?? Number.MAX_SAFE_INTEGER
      return orderA - orderB
    })

  return plugins.map(plugin => {
    const declared = plugin.shortcuts || []
    const resolved = resolveFaceShortcutBindings(declared, overrides?.[plugin.kind])
    return {
      kind: plugin.kind,
      label: labelByKind.get(plugin.kind) || plugin.kind,
      items: declared.map(item => {
        const defaultChord = defaultChordOf(item)
        const chord = resolved[item.id] ?? defaultChord
        return {
          id: item.id,
          label: item.label,
          defaultChord,
          chord,
          customized: isFaceShortcutCustomized(item, chord),
        }
      }),
    }
  })
}
