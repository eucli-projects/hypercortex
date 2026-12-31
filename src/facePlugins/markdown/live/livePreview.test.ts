// @vitest-environment jsdom
// 后续遇到的任何 Markdown 渲染异常或边界缺陷，修复时均须将最小复现用例补充沉淀至此。
import { EditorSelection, EditorState } from '@codemirror/state'
import { EditorView, type DecorationSet } from '@codemirror/view'
import { afterEach, describe, expect, it, vi } from 'vitest'

// plyr 在模块求值阶段读取 window.matchMedia，须在导入 engine 前补齐 jsdom 缺失接口。
vi.hoisted(() => {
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
  if (typeof Range !== 'undefined' && !Range.prototype.getClientRects) {
    Range.prototype.getClientRects = (() => []) as unknown as typeof Range.prototype.getClientRects
  }
  if (typeof Range !== 'undefined' && !Range.prototype.getBoundingClientRect) {
    Range.prototype.getBoundingClientRect = (() =>
      ({ x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0, toJSON: () => ({}) })) as typeof Range.prototype.getBoundingClientRect
  }
})

import { createMarkdownRenderEngine } from '../render/engine'
import { createLivePreviewExtension, refreshLivePreviewEffect } from './livePreviewEngine'
import { createMarkdownLanguageExtension } from './markdownLanguage'
import { createDefaultMarkdownLivePlugins } from './plugins/defaultPlugins'
import type { MarkdownLivePlugin } from './types'
import { rangeIntersectsSelection } from './cursorRange'
import { HYPER_CM6_EDITOR_CSS } from '../../../editor/styles'

vi.mock('../render/vendor', async () => {
  const markedMod = await import('marked')
  const katexMod = await import('katex')
  const marked = (markedMod as any).marked ?? (markedMod as any).default
  const katex = (katexMod as any).default ?? (katexMod as any).katex ?? katexMod
  return { marked, katex, mermaid: null }
})

let activeViews: EditorView[] = []

afterEach(() => {
  for (const view of activeViews) {
    view.destroy()
  }
  activeViews = []
  document.body.innerHTML = ''
})

function mountLiveEditor(
  doc: string,
  opts?: {
    selection?: number | { anchor: number; head?: number }
    noteIndexMap?: Record<string, { title: string; faceIds?: string[] }>
    extraPlugins?: MarkdownLivePlugin[]
    onOpenNoteRef?: (noteId: string, faceId?: string) => void
  },
) {
  const parent = document.createElement('div')
  document.body.appendChild(parent)
  const engine = createMarkdownRenderEngine()
  if (opts?.noteIndexMap) engine.noteIndex = opts.noteIndexMap

  const plugins = [
    ...createDefaultMarkdownLivePlugins(),
    ...(opts?.extraPlugins ?? []),
  ]
  const liveExt = createLivePreviewExtension({
    plugins,
    getEngine: () => engine,
    getNoteIndexMap: () => opts?.noteIndexMap ?? null,
    getOnOpenNoteRef: () => opts?.onOpenNoteRef,
  })

  const sel =
    typeof opts?.selection === 'number'
      ? EditorSelection.cursor(opts.selection)
      : opts?.selection
        ? EditorSelection.single(opts.selection.anchor, opts.selection.head ?? opts.selection.anchor)
        : EditorSelection.cursor(0)

  const state = EditorState.create({
    doc,
    selection: sel,
    extensions: [createMarkdownLanguageExtension(), liveExt],
  })
  const view = new EditorView({ state, parent })
  activeViews.push(view)
  return { view, parent, engine }
}

function moveCursor(view: EditorView, anchor: number, head = anchor) {
  view.dispatch({ selection: EditorSelection.single(anchor, head) })
}

function collectDecorations(view: EditorView): Array<{
  from: number
  to: number
  className: string
  isReplace: boolean
  isWidget: boolean
  isLine: boolean
  block: boolean
}> {
  const out: Array<{
    from: number
    to: number
    className: string
    isReplace: boolean
    isWidget: boolean
    isLine: boolean
    block: boolean
  }> = []
  const sources = view.state.facet(EditorView.decorations)
  for (const src of sources) {
    const set: DecorationSet = typeof src === 'function' ? src(view) : src
    set.between(0, view.state.doc.length, (from, to, value) => {
      const spec = value.spec as Record<string, any>
      const isLine = Boolean(spec?.attributes || (spec?.class && from === to && !spec?.widget && !spec?.inclusive))
      const isWidget = Boolean(spec?.widget)
      const isReplace = from < to && !spec?.class && !spec?.attributes
      out.push({
        from,
        to,
        className: String(spec?.class || ''),
        isReplace,
        isWidget,
        isLine,
        block: Boolean(spec?.block),
      })
    })
  }
  return out
}

describe('cursorRange 选区相交判定', () => {
  it('支持单光标边界含端点相交、范围选区相交与多光标独立判定', () => {
    const cursorAt5 = EditorSelection.create([EditorSelection.cursor(5)])
    expect(rangeIntersectsSelection(cursorAt5, 5, 10)).toBe(true)
    expect(rangeIntersectsSelection(cursorAt5, 1, 5)).toBe(true)
    expect(rangeIntersectsSelection(cursorAt5, 6, 10)).toBe(false)

    const range = EditorSelection.create([EditorSelection.range(3, 8)])
    expect(rangeIntersectsSelection(range, 7, 12)).toBe(true)
    expect(rangeIntersectsSelection(range, 9, 12)).toBe(false)

    const multi = EditorSelection.create([EditorSelection.cursor(2), EditorSelection.cursor(20)])
    expect(rangeIntersectsSelection(multi, 1, 4)).toBe(true)
    expect(rangeIntersectsSelection(multi, 8, 12)).toBe(false)
    expect(rangeIntersectsSelection(multi, 18, 22)).toBe(true)
  })
})

describe('AST 光标级实时预览（Obsidian 级精细展开）', () => {
  it('同行多个行内语法：光标进入加粗时仅展开该加粗的 **，同行斜体/删除线/行内代码保持渲染态', () => {
    const doc = '前文 **加粗** 与 *斜体* 与 ~~删除~~ 与 `代码` 尾文'
    const boldStart = doc.indexOf('**加粗**')
    const italicStart = doc.indexOf('*斜体*')
    const strikeStart = doc.indexOf('~~删除~~')
    const codeStart = doc.indexOf('`代码`')

    const { view } = mountLiveEditor(doc, { selection: 0 })

    // 光标在行首：四组行内标记全部用原生 Decoration.replace 隐藏，无任何 syntax-mark 露出
    let decos = collectDecorations(view)
    expect(decos.some(d => d.isReplace && d.from === boldStart && d.to === boldStart + 2)).toBe(true)
    expect(decos.some(d => d.isReplace && d.from === italicStart && d.to === italicStart + 1)).toBe(true)
    expect(decos.some(d => d.isReplace && d.from === strikeStart && d.to === strikeStart + 2)).toBe(true)
    expect(decos.some(d => d.isReplace && d.from === codeStart && d.to === codeStart + 1)).toBe(true)
    expect(decos.some(d => d.className.includes('cm-hc-bold'))).toBe(true)
    expect(decos.some(d => d.className.includes('cm-hc-italic'))).toBe(true)
    expect(decos.some(d => d.className.includes('cm-hc-strikethrough'))).toBe(true)
    expect(decos.some(d => d.className.includes('cm-hc-inline-code'))).toBe(true)

    // 光标移入「加粗」内部：仅加粗的 ** 展开为可见语法标记，同行斜体、删除线、行内代码仍保持隐藏！
    moveCursor(view, boldStart + 3)
    decos = collectDecorations(view)
    expect(decos.some(d => d.isReplace && d.from === boldStart && d.to === boldStart + 2)).toBe(false)
    expect(decos.some(d => d.className.includes('cm-hc-syntax-mark') && d.from === boldStart && d.to === boldStart + 2)).toBe(true)
    expect(decos.some(d => d.isReplace && d.from === italicStart && d.to === italicStart + 1)).toBe(true)
    expect(decos.some(d => d.isReplace && d.from === strikeStart && d.to === strikeStart + 2)).toBe(true)
    expect(decos.some(d => d.isReplace && d.from === codeStart && d.to === codeStart + 1)).toBe(true)

    // 光标离开加粗进入斜体：加粗立刻收回渲染态，仅斜体展开
    moveCursor(view, italicStart + 2)
    decos = collectDecorations(view)
    expect(decos.some(d => d.isReplace && d.from === boldStart && d.to === boldStart + 2)).toBe(true)
    expect(decos.some(d => d.isReplace && d.from === italicStart && d.to === italicStart + 1)).toBe(false)
    expect(decos.some(d => d.className.includes('cm-hc-syntax-mark') && d.from === italicStart)).toBe(true)
  })

  it('正确处理嵌套粗斜体 ***text***、反斜杠转义 \\* 与行内代码内禁止误解析', () => {
    const doc = '测试 ***粗斜*** 与 \\*非斜体\\* 与 `**非加粗** [[note_id=n1]] $x^2$`'
    const { view } = mountLiveEditor(doc, {
      selection: 0,
      noteIndexMap: { n1: { title: '不应展开' } },
    })

    const decos = collectDecorations(view)
    expect(decos.some(d => d.className.includes('cm-hc-bold'))).toBe(true)
    expect(decos.some(d => d.className.includes('cm-hc-italic'))).toBe(true)
    // 转义斜杠在光标未触碰时自动隐藏，且 \* 间文本不会误变成斜体
    const escapedStart = doc.indexOf('\\*非斜体\\*')
    expect(decos.some(d => d.isReplace && d.from === escapedStart && d.to === escapedStart + 1)).toBe(true)
    expect(decos.some(d => d.className.includes('cm-hc-italic') && d.from >= escapedStart)).toBe(false)
    // 行内代码中的 **、[[...]]、$...$ 均不得被误渲染成组件
    expect(view.dom.querySelector('.hc-note-ref')).toBeNull()
    expect(view.dom.querySelector('.cm-hc-inline-math')).toBeNull()
  })

  it('标题、链接、引用块、列表与可点击任务复选框均按光标粒度精确切换', () => {
    const doc = [
      '# 一级标题',
      '查看 [官网](https://example.com) 链接',
      '> 引用段落',
      '- 无序项',
      '- [ ] 待办任务',
      '- [x] 已完成任务',
      '---',
      '尾行',
    ].join('\n')
    const tailPos = doc.length
    const { view } = mountLiveEditor(doc, { selection: tailPos })

    // 标题：离开时隐藏 "# "，标题行保留 h1 样式；进入标题时露出 "# " 且仍保留 h1 样式
    let decos = collectDecorations(view)
    expect(decos.some(d => d.isReplace && d.from === 0 && d.to === 2)).toBe(true)
    expect(decos.some(d => d.className.includes('cm-hc-h1-line'))).toBe(true)

    moveCursor(view, 3)
    decos = collectDecorations(view)
    expect(decos.some(d => d.isReplace && d.from === 0 && d.to === 2)).toBe(false)
    expect(decos.some(d => d.className.includes('cm-hc-h1-line'))).toBe(true)

    // 回到尾行，验证链接、引用、无序圆点、任务复选框、水平线渲染
    moveCursor(view, tailPos)
    decos = collectDecorations(view)
    const linkStart = doc.indexOf('[官网]')
    expect(decos.some(d => d.isReplace && d.from === linkStart && d.to === linkStart + 1)).toBe(true)
    expect(decos.some(d => d.className.includes('cm-hc-link-text'))).toBe(true)
    expect(decos.some(d => d.className.includes('cm-hc-blockquote-line'))).toBe(true)
    expect(view.dom.querySelector('.cm-hc-bullet')).not.toBeNull()
    expect(view.dom.querySelector('.cm-hc-hr-widget')).not.toBeNull()

    // 任务复选框可交互：点击未完成复选框直接写回 Markdown 的 [x]
    const checkboxes = view.dom.querySelectorAll<HTMLInputElement>('input.cm-hc-task-checkbox')
    expect(checkboxes.length).toBe(2)
    expect(checkboxes[0].checked).toBe(false)
    expect(checkboxes[1].checked).toBe(true)
    checkboxes[0].click()
    expect(view.state.doc.toString()).toContain('- [x] 待办任务')
  })
})

describe('代码块原地编辑与块级实时预览', () => {
  it('代码块不整块替换为静态卡片：保留原地可编辑代码行与顶部语言栏/复制按钮，仅围栏行按光标展开', () => {
    const doc = [
      '前文段落',
      '```ts',
      'const answer = 42',
      '```',
      '后文段落',
    ].join('\n')
    const { view } = mountLiveEditor(doc, { selection: 0 })

    // 光标在代码块外：顶部栏组件呈现 ts 语言标签与复制按钮，代码体仍是可编辑的原生代码行（未被整块替换）
    const header = view.dom.querySelector('.cm-hc-code-header')
    expect(header).not.toBeNull()
    expect(header?.textContent?.toLowerCase()).toContain('ts')
    expect(header?.querySelector('button[data-act="copy-code"]')).not.toBeNull()
    expect(view.dom.querySelector('.hc-cm6-preview[data-kind="code"]')).toBeNull()
    const bodyPos = doc.indexOf('const answer')
    const decosOutside = collectDecorations(view)
    expect(decosOutside.some(d => d.className.includes('cm-hc-code-line') && d.from <= bodyPos)).toBe(true)

    // 光标直接进入代码体：原地编辑不跳变，顶部栏仍在，围栏保持整洁折叠
    moveCursor(view, bodyPos + 4)
    expect(view.dom.querySelector('.cm-hc-code-header')).not.toBeNull()

    // 光标移到开围栏行：围栏源码露出供修改语言
    const fenceLinePos = doc.indexOf('```ts')
    moveCursor(view, fenceLinePos + 2)
    const decosOnFence = collectDecorations(view)
    expect(decosOnFence.some(d => d.className.includes('cm-hc-code-fence-line') && d.from === fenceLinePos)).toBe(true)
  })

  it('Mermaid、块公式与 GFM 表格离焦呈现预览组件，光标进入立即展开源码；未闭合代码块不崩溃', () => {
    const doc = [
      '引导行',
      '```mermaid',
      'graph TD; A-->B',
      '```',
      '',
      '$$',
      'E = mc^2',
      '$$',
      '',
      '| 列A | 列B |',
      '| --- | --- |',
      '| 1 | 2 |',
    ].join('\n')
    const { view } = mountLiveEditor(doc, { selection: 0 })

    expect(view.dom.querySelector('.hc-cm6-preview[data-kind="mermaid"]')).not.toBeNull()
    expect(view.dom.querySelector('.hc-cm6-preview[data-kind="latex"]')).not.toBeNull()
    expect(view.dom.querySelector('.hc-cm6-preview[data-kind="table"]')).not.toBeNull()

    // 光标进入表格内部：仅表格展开源码，Mermaid 与块公式保持预览
    moveCursor(view, doc.indexOf('| 1 | 2 |') + 2)
    expect(view.dom.querySelector('.hc-cm6-preview[data-kind="table"]')).toBeNull()
    expect(view.dom.querySelector('.hc-cm6-preview[data-kind="mermaid"]')).not.toBeNull()
    expect(view.dom.querySelector('.hc-cm6-preview[data-kind="latex"]')).not.toBeNull()

    // 未闭合围栏不得抛出异常
    expect(() => mountLiveEditor('```ts\nconst broken = 1')).not.toThrow()
  })
})

describe('自定义插件化渲染：双向笔记引用、附件占位符、行内公式与第三方扩展', () => {
  it('双向笔记引用与行内公式均实现光标级展开（同行另一处保持渲染），并支持面徽标与失效态', () => {
    const doc = '看 [[note_id=n1|face=mindmap|title=|remarks=导图]] 与 [[note_id=missing|title=已删]] 与 $a+b$ 结束'
    const firstRefStart = doc.indexOf('[[note_id=n1')
    const mathStart = doc.indexOf('$a+b$')

    const { view } = mountLiveEditor(doc, {
      selection: 0,
      noteIndexMap: {
        n1: { title: '目标笔记', faceIds: ['markdown', 'mindmap'] },
      },
    })

    // 光标在行首：两个引用与一个公式全部渲染，且第一个带 mindmap 面徽标、第二个呈失效态
    let refs = view.dom.querySelectorAll('.hc-note-ref')
    expect(refs.length).toBe(2)
    expect(refs[0].textContent).toContain('目标笔记')
    expect(refs[0].querySelector('.hc-note-ref-badge')?.textContent).toBe('mindmap')
    expect(refs[1].classList.contains('hc-note-ref--broken')).toBe(true)
    expect(view.dom.querySelector('.cm-hc-inline-math')).not.toBeNull()

    // 光标仅进入第一个引用：第二个引用和行内公式在同行保持渲染！
    moveCursor(view, firstRefStart + 5)
    refs = view.dom.querySelectorAll('.hc-note-ref')
    expect(refs.length).toBe(1)
    expect(refs[0].classList.contains('hc-note-ref--broken')).toBe(true)
    expect(view.dom.querySelector('.cm-hc-inline-math')).not.toBeNull()

    // 光标仅进入公式：两个引用立刻恢复渲染，仅公式展开源码
    moveCursor(view, mathStart + 2)
    expect(view.dom.querySelectorAll('.hc-note-ref').length).toBe(2)
    expect(view.dom.querySelector('.cm-hc-inline-math')).toBeNull()

    // 触发外部刷新信号（如索引变化）仍正常重建
    view.dispatch({ effects: refreshLivePreviewEffect.of(Date.now()) })
    expect(view.dom.querySelectorAll('.hc-note-ref').length).toBe(2)
  })

  it('附件占位符按光标粒度展开，且代码块内的附件语法绝不误渲染', () => {
    const doc = [
      '前文 {{asset:report.pdf|年度报告}} 中间 **重点** 结尾',
      '{{asset:hero.png||320}}',
      '```md',
      '{{asset:ignored.png}}',
      '```',
    ].join('\n')
    const { view } = mountLiveEditor(doc, { selection: 0 })

    expect(view.dom.querySelector('.hc-cm6-inline-preview[data-kind="asset-inline"]')).not.toBeNull()
    expect(view.dom.querySelectorAll('.hc-cm6-preview[data-kind="asset"]').length).toBe(1)

    // 光标移入行内附件占位符：该占位符展开，同行 **重点** 仍保持渲染！
    const inlineAssetPos = doc.indexOf('{{asset:report.pdf')
    const boldStart = doc.indexOf('**重点**')
    moveCursor(view, inlineAssetPos + 4)
    expect(view.dom.querySelector('.hc-cm6-inline-preview[data-kind="asset-inline"]')).toBeNull()
    const decos = collectDecorations(view)
    expect(decos.some(d => d.isReplace && d.from === boldStart && d.to === boldStart + 2)).toBe(true)
  })

  it('支持通过统一插件接口无侵入挂载自定义语法渲染插件', () => {
    const customMarkPlugin: MarkdownLivePlugin = {
      id: 'custom-highlight',
      buildInlineDecorations(ctx) {
        const text = ctx.doc.toString()
        const re = /==([^=\n]+)==/g
        for (let m = re.exec(text); m; m = re.exec(text)) {
          const from = m.index
          const to = from + m[0].length
          if (ctx.isInsideCode(from, to)) continue
          const touched = ctx.intersectsSelection(from, to)
          if (touched) {
            ctx.addMark(from, from + 2, 'cm-hc-syntax-mark')
            ctx.addMark(to - 2, to, 'cm-hc-syntax-mark')
          } else {
            ctx.addReplace(from, from + 2)
            ctx.addReplace(to - 2, to)
          }
          ctx.addMark(from + 2, to - 2, 'cm-hc-custom-highlight')
        }
      },
    }

    const doc = '正文 ==高亮重点== 结束'
    const { view } = mountLiveEditor(doc, { selection: 0, extraPlugins: [customMarkPlugin] })
    const start = doc.indexOf('==高亮重点==')

    let decos = collectDecorations(view)
    expect(decos.some(d => d.isReplace && d.from === start && d.to === start + 2)).toBe(true)
    expect(decos.some(d => d.className.includes('cm-hc-custom-highlight'))).toBe(true)

    moveCursor(view, start + 3)
    decos = collectDecorations(view)
    expect(decos.some(d => d.isReplace && d.from === start && d.to === start + 2)).toBe(false)
    expect(decos.some(d => d.className.includes('cm-hc-syntax-mark') && d.from === start)).toBe(true)
  })
})

describe('光标与选区防隐身样式契约', () => {
  it('彻底杜绝 font-size:0 隐藏黑魔法，并保证选区层与光标层高于代码块背景', () => {
    expect(HYPER_CM6_EDITOR_CSS).not.toMatch(/font-size\s*:\s*0(?!\.\d)/i)
    expect(HYPER_CM6_EDITOR_CSS).not.toMatch(/line-height\s*:\s*0(?!\.\d)/i)
    expect(HYPER_CM6_EDITOR_CSS).toContain('.cm-selectionLayer')
    expect(HYPER_CM6_EDITOR_CSS).toContain('.cm-cursorLayer')
    expect(HYPER_CM6_EDITOR_CSS).toMatch(/\.cm-cursor\b[^}]*border-left\s*:/)
  })
})
