import * as React from 'react'

import { parseListDocument, serializeListDocument, type ListDocumentV1 } from './listDocument'

const MAX_HISTORY_STEPS = 80

export type ListUndoBannerState = {
  message: string
  canUndo: boolean
}

type HistoryStackState = {
  past: ListDocumentV1[]
  future: ListDocumentV1[]
  banner: ListUndoBannerState | null
}

export type ListDocumentHistory = {
  doc: ListDocumentV1
  canUndo: boolean
  canRedo: boolean
  banner: ListUndoBannerState | null
  /** 结构性修改（增删排序改色标等）：立即入撤回栈并清空重做栈。 */
  commitStructural: (nextDoc: ListDocumentV1, opts?: { banner?: ListUndoBannerState | null }) => void
  /** 文本输入修改：同一次聚焦连打合并为一条撤回快照，避免逐字符占满历史栈。 */
  commitTyping: (typingKey: string, nextDoc: ListDocumentV1) => void
  /** 视觉状态切换（如展开已有子项、折叠多行内容）：写回内容但不污染撤回栈。 */
  commitSilent: (nextDoc: ListDocumentV1) => void
  /** 输入框重新获得焦点时重置连打合并键。 */
  resetTypingSession: () => void
  undo: () => void
  redo: () => void
  dismissBanner: () => void
}

/**
 * 列表面撤回/重做历史控制器（纯 React 状态 + 回调，零 useEffect，零定时器）：
 * 供 ListEditView（顶部工具栏撤回/重做按钮）与 ListFaceCanvas（快捷键与底部撤回胶囊）共用。
 */
export function useListDocumentHistory(params: {
  content: string
  onChange?: (next: string) => void
}): ListDocumentHistory {
  const { content, onChange } = params
  const doc = React.useMemo(() => parseListDocument(content), [content])

  const [stack, setStack] = React.useState<HistoryStackState>({
    past: [],
    future: [],
    banner: null,
  })
  const typingKeyRef = React.useRef<string | null>(null)

  const emitDoc = React.useCallback(
    (nextDoc: ListDocumentV1) => {
      onChange?.(serializeListDocument(nextDoc))
    },
    [onChange],
  )

  const commitStructural = React.useCallback(
    (nextDoc: ListDocumentV1, opts?: { banner?: ListUndoBannerState | null }) => {
      if (nextDoc === doc) return
      typingKeyRef.current = null
      setStack(prev => {
        const nextPast = prev.past.length >= MAX_HISTORY_STEPS
          ? [...prev.past.slice(prev.past.length - MAX_HISTORY_STEPS + 1), doc]
          : [...prev.past, doc]
        return {
          past: nextPast,
          future: [],
          banner: opts && 'banner' in opts ? (opts.banner ?? null) : null,
        }
      })
      emitDoc(nextDoc)
    },
    [doc, emitDoc],
  )

  const commitTyping = React.useCallback(
    (typingKey: string, nextDoc: ListDocumentV1) => {
      if (nextDoc === doc) return
      if (typingKeyRef.current !== typingKey) {
        typingKeyRef.current = typingKey
        setStack(prev => {
          const nextPast = prev.past.length >= MAX_HISTORY_STEPS
            ? [...prev.past.slice(prev.past.length - MAX_HISTORY_STEPS + 1), doc]
            : [...prev.past, doc]
          return { past: nextPast, future: [], banner: null }
        })
      }
      emitDoc(nextDoc)
    },
    [doc, emitDoc],
  )

  const commitSilent = React.useCallback(
    (nextDoc: ListDocumentV1) => {
      if (nextDoc === doc) return
      emitDoc(nextDoc)
    },
    [doc, emitDoc],
  )

  const resetTypingSession = React.useCallback(() => {
    typingKeyRef.current = null
  }, [])

  const undo = React.useCallback(() => {
    typingKeyRef.current = null
    if (stack.past.length === 0) return
    const target = stack.past[stack.past.length - 1]
    setStack(prev => {
      if (prev.past.length === 0) return prev
      return {
        past: prev.past.slice(0, -1),
        future: [...prev.future, doc],
        banner: { message: '已撤回上一步操作', canUndo: false },
      }
    })
    emitDoc(target)
  }, [doc, emitDoc, stack.past])

  const redo = React.useCallback(() => {
    typingKeyRef.current = null
    if (stack.future.length === 0) return
    const target = stack.future[stack.future.length - 1]
    setStack(prev => {
      if (prev.future.length === 0) return prev
      return {
        past: [...prev.past, doc],
        future: prev.future.slice(0, -1),
        banner: { message: '已重做操作', canUndo: false },
      }
    })
    emitDoc(target)
  }, [doc, emitDoc, stack.future])

  const dismissBanner = React.useCallback(() => {
    setStack(prev => (prev.banner ? { ...prev, banner: null } : prev))
  }, [])

  return {
    doc,
    canUndo: stack.past.length > 0,
    canRedo: stack.future.length > 0,
    banner: stack.banner,
    commitStructural,
    commitTyping,
    commitSilent,
    resetTypingSession,
    undo,
    redo,
    dismissBanner,
  }
}
