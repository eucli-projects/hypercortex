// @vitest-environment jsdom
// 后续遇到的任何 Markdown 渲染异常或边界缺陷，修复时均须将最小复现用例补充沉淀至此。
import { describe, expect, it, vi } from 'vitest'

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
})

import { createMarkdownRenderEngine } from './engine'
import { ENGINE_MARKDOWN_CSS } from './styles'
import { SHARED_MARKDOWN_TYPOGRAPHY_CSS } from './typography'
import { highlightCodeSnippet } from '../live/codeHighlight'

vi.mock('./vendor', async () => {
  const markedMod = await import('marked')
  const katexMod = await import('katex')
  const marked = (markedMod as any).marked ?? (markedMod as any).default
  const katex = (katexMod as any).default ?? (katexMod as any).katex ?? katexMod
  return { marked, katex, mermaid: null }
})

describe('Markdown 阅读态全量语法与边界回归测试', () => {
  it('正确渲染全套 GFM 语法：六级标题、中英混排加粗斜体、删除线、任务清单、嵌套列表、表格与分割线', () => {
    const engine = createMarkdownRenderEngine()
    const el = document.createElement('div')
    const sample = [
      '# 标题一',
      '## 标题二',
      '### 标题三',
      '#### 标题四',
      '中文**加粗**与*斜体*与***粗斜***与~~删除线~~与`行内代码`',
      '',
      '- [ ] 未完成事项',
      '- [x] 已完成事项',
      '  - 子列表条目',
      '',
      '> 第一层引用',
      '>',
      '>> 嵌套引用',
      '',
      '---',
      '',
      '| 名称 | 数值 |',
      '| :--- | ---: |',
      '| Alpha | 100 |',
    ].join('\n')

    engine.renderInto(el, sample)

    expect(el.querySelector('h1')?.textContent).toBe('标题一')
    expect(el.querySelector('h2')?.textContent).toBe('标题二')
    expect(el.querySelector('h3')?.textContent).toBe('标题三')
    expect(el.querySelector('h4')?.textContent).toBe('标题四')
    expect(el.querySelector('strong')?.textContent).toBe('加粗')
    expect(el.querySelector('em')?.textContent).toBe('斜体')
    expect(el.querySelector('del')?.textContent).toBe('删除线')
    expect(el.querySelector('code')?.textContent).toBe('行内代码')
    expect(el.querySelectorAll('input[type="checkbox"]').length).toBe(2)
    expect(el.querySelectorAll('blockquote').length).toBeGreaterThanOrEqual(2)
    expect(el.querySelector('hr')).not.toBeNull()
    expect(el.querySelector('table tbody tr td')?.textContent).toBe('Alpha')
  })

  it('货币金额与异常公式不误判不崩溃，双反引号包裹内部反引号完整保留', () => {
    const engine = createMarkdownRenderEngine()
    const el = document.createElement('div')
    const sample = [
      '价格在 $10 到 $20 之间，不是公式；真正公式是 $E = mc^2$。',
      '反引号嵌套：``code with ` inside`` 与 `$a+b$` 不渲染公式。',
      '容错畸形公式：$\\invalidmacro{x}$ 仍安全呈现。',
    ].join('\n\n')

    expect(() => engine.renderInto(el, sample)).not.toThrow()
    const mathNodes = Array.from(el.querySelectorAll('.math-inline[data-tex]'))
    expect(mathNodes.map(n => n.getAttribute('data-tex'))).toEqual(['E = mc^2', '\\invalidmacro{x}'])
    expect(el.textContent).toContain('$10')
    expect(el.textContent).toContain('$20')
    const codes = Array.from(el.querySelectorAll('code')).map(c => c.textContent)
    expect(codes).toContain('code with ` inside')
    expect(codes).toContain('$a+b$')
  })

  it('代码块保留原始文本并标注语言标签，共享 Lezer 高亮器可对常见语言生成语义高亮片段', async () => {
    const engine = createMarkdownRenderEngine()
    const el = document.createElement('div')
    engine.renderInto(el, '```typescript\nconst count: number = 42\n```')

    const pre = el.querySelector('pre.fw-code-block')
    expect(pre).not.toBeNull()
    expect(pre?.getAttribute('data-lang')).toBe('typescript')
    expect(pre?.querySelector('code')?.textContent).toBe('const count: number = 42\n')

    const tokens = await highlightCodeSnippet('const count: number = 42', 'typescript')
    expect(tokens.length).toBeGreaterThan(1)
    expect(tokens.some(t => t.className.includes('hc-tok-keyword') && t.text === 'const')).toBe(true)
    expect(tokens.some(t => t.className.includes('hc-tok-number') && t.text === '42')).toBe(true)
    expect(tokens.map(t => t.text).join('')).toBe('const count: number = 42')
  })

  it('自定义占位符防 XSS 注入且与复杂行内语法混排时保持正确解析', () => {
    const engine = createMarkdownRenderEngine()
    engine.noteIndex = {
      n1: { title: '安全<script>alert(1)</script>笔记', faceIds: ['markdown'] },
    }
    const el = document.createElement('div')
    engine.renderInto(
      el,
      '前面 **加粗** [[note_id=n1|face=markdown|title=|remarks="quoted"]] 与 {{asset:a.png|图<1>|240}} 后面',
    )
    expect(el.querySelector('script')).toBeNull()
    const ref = el.querySelector('a.hc-note-ref')
    expect(ref?.textContent).toContain('安全<script>alert(1)</script>笔记')
    expect(ref?.querySelector('.hc-note-ref-badge')?.textContent).toBe('markdown')
    const asset = el.querySelector('.hc-asset[data-hc-asset-ref="a.png"]')
    expect(asset?.getAttribute('data-hc-asset-width')).toBe('240')
  })

  it('编辑态与阅读态共享同一套排版令牌，且杜绝任何渐变与硬编码暗字残留', () => {
    expect(SHARED_MARKDOWN_TYPOGRAPHY_CSS).toContain('--hc-md-font-size')
    expect(SHARED_MARKDOWN_TYPOGRAPHY_CSS).toContain('--hc-md-line-height')
    expect(SHARED_MARKDOWN_TYPOGRAPHY_CSS).toContain('--hc-md-h1-size')
    expect(SHARED_MARKDOWN_TYPOGRAPHY_CSS).toContain('.hc-tok-keyword')
    expect(SHARED_MARKDOWN_TYPOGRAPHY_CSS).not.toMatch(/gradient/i)
    expect(ENGINE_MARKDOWN_CSS).toContain('var(--hc-md-font-size)')
    expect(ENGINE_MARKDOWN_CSS).not.toMatch(/gradient/i)
  })
})
