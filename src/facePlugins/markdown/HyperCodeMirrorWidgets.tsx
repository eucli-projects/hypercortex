import { EditorView, WidgetType } from '@codemirror/view'
import { katex } from './render/vendor'
import type { MarkdownRenderEngine } from './render/engine'
import type { BlockRenderedHook } from './live/types'

export type LiveBlockWidgetKind = 'latex' | 'mermaid' | 'table'

function requestCmLayout(view: EditorView) {
  try {
    // CM6 的高度映射依赖测量周期；异步媒体/图表渲染完成后主动请求测量避免错位。
    view.requestMeasure({
      read: () => null,
      write: () => {},
    })
  } catch {
    // 视图已销毁时静默忽略。
  }
}

async function copyTextToClipboard(text: string, writeClipboardText?: (text: string) => Promise<void>) {
  const t = String(text || '')
  if (!t) return false
  try {
    if (typeof writeClipboardText === 'function') {
      await writeClipboardText(t)
      return true
    }
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(t)
      return true
    }
  } catch {
    // 异步剪贴板写入失败时降级到隐藏 textarea + execCommand。
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = t
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.left = '-9999px'
    ta.style.top = '0'
    document.body.appendChild(ta)
    ta.select()
    ta.setSelectionRange(0, ta.value.length)
    const ok = document.execCommand('copy')
    ta.remove()
    return !!ok
  } catch {
    return false
  }
}

export class BulletWidget extends WidgetType {
  constructor(readonly indent = 0) {
    super()
  }
  eq(other: WidgetType) {
    return other instanceof BulletWidget && other.indent === this.indent
  }
  toDOM() {
    const span = document.createElement('span')
    span.className = 'cm-hc-bullet'
    span.textContent = '\u2002'.repeat(this.indent) + '•\u2002'
    return span
  }
}

export class TaskCheckboxWidget extends WidgetType {
  constructor(
    readonly checked: boolean,
    readonly markerFrom: number,
    readonly markerTo: number,
  ) {
    super()
  }

  eq(other: WidgetType) {
    return (
      other instanceof TaskCheckboxWidget &&
      other.checked === this.checked &&
      other.markerFrom === this.markerFrom &&
      other.markerTo === this.markerTo
    )
  }

  toDOM(view: EditorView) {
    const wrap = document.createElement('span')
    wrap.className = 'cm-hc-task-wrap'

    const input = document.createElement('input')
    input.type = 'checkbox'
    input.className = 'cm-hc-task-checkbox'
    input.checked = this.checked
    input.setAttribute('aria-label', this.checked ? '标记为未完成' : '标记为已完成')
    input.addEventListener('mousedown', e => {
      e.preventDefault()
      e.stopPropagation()
    })
    input.addEventListener('click', e => {
      e.stopPropagation()
      const nextText = this.checked ? '[ ]' : '[x]'
      if (this.markerTo <= view.state.doc.length) {
        view.dispatch({
          changes: { from: this.markerFrom, to: this.markerTo, insert: nextText },
        })
      }
    })

    wrap.appendChild(input)
    return wrap
  }

  ignoreEvent() {
    return true
  }
}

export class HorizontalRuleWidget extends WidgetType {
  eq(other: WidgetType) {
    return other instanceof HorizontalRuleWidget
  }
  toDOM() {
    const span = document.createElement('span')
    span.className = 'cm-hc-hr-widget'
    span.setAttribute('aria-hidden', 'true')
    return span
  }
  ignoreEvent() {
    return false
  }
}

export class CodeBlockHeaderWidget extends WidgetType {
  constructor(
    readonly lang: string,
    readonly code: string,
    readonly getWriteClipboardText: (() => ((text: string) => Promise<void>) | undefined) | undefined,
    readonly getShowToast: (() => ((message: string) => Promise<void> | void) | undefined) | undefined,
  ) {
    super()
  }

  eq(other: WidgetType) {
    return other instanceof CodeBlockHeaderWidget && other.lang === this.lang && other.code === this.code
  }

  toDOM() {
    const bar = document.createElement('div')
    bar.className = 'cm-hc-code-header'

    const badge = document.createElement('span')
    badge.className = 'cm-hc-code-lang'
    badge.textContent = this.lang || 'text'

    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'cm-hc-code-copy-btn'
    btn.setAttribute('data-act', 'copy-code')
    btn.setAttribute('title', '复制代码')
    btn.setAttribute('aria-label', '复制代码')
    btn.textContent = '复制'
    btn.addEventListener('mousedown', e => {
      e.preventDefault()
      e.stopPropagation()
    })
    btn.addEventListener('click', e => {
      e.preventDefault()
      e.stopPropagation()
      void copyTextToClipboard(this.code, this.getWriteClipboardText?.())
        .then(ok => {
          btn.setAttribute('data-state', ok ? 'ok' : 'fail')
          btn.textContent = ok ? '已复制' : '失败'
          if (ok) void Promise.resolve(this.getShowToast?.()?.('已复制代码')).catch(() => undefined)
        })
        .catch(() => {
          btn.setAttribute('data-state', 'fail')
          btn.textContent = '失败'
        })
    })

    bar.appendChild(badge)
    bar.appendChild(btn)
    return bar
  }

  ignoreEvent(e: Event) {
    const target = e.target instanceof Element ? e.target : null
    if (target?.closest?.('button')) return true
    return false
  }
}

export class CodeBlockFooterWidget extends WidgetType {
  eq(other: WidgetType) {
    return other instanceof CodeBlockFooterWidget
  }
  toDOM() {
    const cap = document.createElement('div')
    cap.className = 'cm-hc-code-footer'
    cap.setAttribute('aria-hidden', 'true')
    return cap
  }
  ignoreEvent() {
    return false
  }
}

export class InlineMathWidget extends WidgetType {
  constructor(
    readonly tex: string,
    readonly writeClipboardText: (() => ((text: string) => Promise<void>) | undefined) | undefined,
    readonly showToast: (() => ((message: string) => Promise<void> | void) | undefined) | undefined,
  ) {
    super()
  }

  eq(other: WidgetType) {
    return other instanceof InlineMathWidget && other.tex === this.tex
  }

  toDOM(view: EditorView) {
    const span = document.createElement('span')
    span.className = 'cm-hc-inline-math math-inline fw-math-host'
    span.setAttribute('data-tex', this.tex)

    const inner = document.createElement('span')
    inner.className = 'cm-hc-inline-math-inner'

    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'fw-math-copy'
    btn.setAttribute('aria-label', '复制 LaTeX 公式')
    btn.textContent = '⧉'
    btn.addEventListener('click', e => {
      e.preventDefault()
      e.stopPropagation()
      void copyTextToClipboard(`$${this.tex}$`, this.writeClipboardText?.())
        .then(ok => {
          if (ok) void Promise.resolve(this.showToast?.()?.('已复制公式')).catch(() => undefined)
        })
        .catch(() => undefined)
    })
    span.appendChild(inner)
    span.appendChild(btn)

    if (katex && typeof katex.render === 'function') {
      try {
        katex.render(this.tex, inner, { displayMode: false, throwOnError: false })
      } catch {
        inner.textContent = this.tex
      }
    } else {
      inner.textContent = this.tex
    }
    requestAnimationFrame(() => requestCmLayout(view))
    return span
  }

  ignoreEvent(e: Event) {
    const target = e.target instanceof Element ? e.target : null
    if (target?.closest?.('button, a, input, textarea, select')) return true
    return false
  }
}

export type InlineNoteRefState = 'ok' | 'broken' | 'face-gone'

export class InlineNoteRefWidget extends WidgetType {
  constructor(
    readonly noteId: string,
    readonly faceId: string,
    readonly label: string,
    readonly state: InlineNoteRefState,
    readonly remarks: string,
    readonly getOnOpenNoteRef?: () => ((noteId: string, faceId?: string) => void) | undefined,
  ) {
    super()
  }

  eq(other: WidgetType) {
    return (
      other instanceof InlineNoteRefWidget &&
      other.noteId === this.noteId &&
      other.faceId === this.faceId &&
      other.label === this.label &&
      other.state === this.state &&
      other.remarks === this.remarks
    )
  }

  toDOM() {
    const el = document.createElement('a')
    el.className =
      this.state === 'broken'
        ? 'hc-note-ref hc-note-ref--broken'
        : this.state === 'face-gone'
          ? 'hc-note-ref hc-note-ref--face-gone'
          : 'hc-note-ref'
    el.setAttribute('data-note-id', this.noteId)
    if (this.faceId) el.setAttribute('data-face-id', this.faceId)
    if (this.remarks) el.setAttribute('data-note-remarks', this.remarks)
    el.setAttribute('title', this.state === 'broken' ? '目标笔记不存在' : '点击编辑源码 · Ctrl/Cmd+点击跳转笔记')

    if (this.state === 'broken') {
      el.textContent = `不存在笔记：${this.label}`
    } else if (this.state === 'face-gone') {
      el.textContent = `此面已失效：${this.label}`
    } else {
      el.textContent = this.label
      if (this.faceId) {
        const badge = document.createElement('span')
        badge.className = 'hc-note-ref-badge'
        badge.textContent = this.faceId
        el.appendChild(badge)
      }
    }

    el.addEventListener('click', e => {
      if (!(e.ctrlKey || e.metaKey)) return
      const openNote = this.getOnOpenNoteRef?.()
      if (!openNote) return
      e.preventDefault()
      e.stopPropagation()
      openNote(this.noteId, this.faceId || undefined)
    })
    return el
  }

  ignoreEvent(e: Event) {
    if (e instanceof MouseEvent && (e.ctrlKey || e.metaKey)) return true
    const target = e.target instanceof Element ? e.target : null
    if (target?.closest?.('button,input,textarea,select')) return true
    return false
  }
}

export class HyperBlockWidget extends WidgetType {
  private cleanup?: () => void

  constructor(
    readonly kind: LiveBlockWidgetKind,
    readonly source: string,
    readonly onBlockRendered: (() => BlockRenderedHook | undefined) | undefined,
    readonly engine: MarkdownRenderEngine,
  ) {
    super()
  }

  eq(other: WidgetType) {
    return other instanceof HyperBlockWidget && other.kind === this.kind && other.source === this.source
  }

  toDOM(view: EditorView) {
    const wrap = document.createElement('div')
    wrap.className = 'hc-cm6-preview'
    wrap.setAttribute('data-kind', this.kind)

    const inner = document.createElement('div')
    inner.className = 'hc-render'
    wrap.appendChild(inner)

    const runPostRender = () => {
      this.cleanup?.()
      this.cleanup = undefined
      const hook = this.onBlockRendered?.()
      const cleanup = hook?.(inner, () => requestCmLayout(view))
      if (typeof cleanup === 'function') this.cleanup = cleanup
    }

    this.engine.renderInto(inner, this.source, {
      onAsyncLayout: () => {
        requestCmLayout(view)
        runPostRender()
      },
    })

    runPostRender()
    requestCmLayout(view)
    return wrap
  }

  ignoreEvent(e: Event) {
    const target = e.target instanceof Element ? e.target : null
    if (target?.closest?.('button, a, input, textarea, select')) return true
    return false
  }

  destroy() {
    this.cleanup?.()
    this.cleanup = undefined
  }
}

export class AssetPlaceholderWidget extends WidgetType {
  private cleanup?: () => void

  constructor(
    readonly source: string,
    readonly onBlockRendered: (() => BlockRenderedHook | undefined) | undefined,
    readonly inline: boolean,
    readonly engine: MarkdownRenderEngine,
  ) {
    super()
  }

  eq(other: WidgetType) {
    return other instanceof AssetPlaceholderWidget && other.source === this.source && other.inline === this.inline
  }

  toDOM(view: EditorView) {
    const wrap = document.createElement(this.inline ? 'span' : 'div')
    wrap.className = this.inline ? 'hc-cm6-inline-preview' : 'hc-cm6-preview'
    wrap.setAttribute('data-kind', this.inline ? 'asset-inline' : 'asset')

    const inner = document.createElement(this.inline ? 'span' : 'div')
    inner.className = 'hc-render'
    wrap.appendChild(inner)

    const runPostRender = () => {
      this.cleanup?.()
      this.cleanup = undefined
      const hook = this.onBlockRendered?.()
      const cleanup = hook?.(inner, () => requestCmLayout(view))
      if (typeof cleanup === 'function') this.cleanup = cleanup
    }

    this.engine.renderInto(inner, this.source, {
      onAsyncLayout: () => {
        requestCmLayout(view)
        runPostRender()
      },
      assetInline: this.inline,
    })

    runPostRender()
    requestCmLayout(view)
    return wrap
  }

  ignoreEvent(e: Event) {
    const target = e.target instanceof Element ? e.target : null
    if (target?.closest?.('button, a, input, textarea, select, audio, video, .hc-vp-root')) return true
    return false
  }

  destroy() {
    this.cleanup?.()
    this.cleanup = undefined
  }
}
