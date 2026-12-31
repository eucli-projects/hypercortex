import * as React from 'react'
import { Box } from '@mui/material'

import type { FaceContentPreviewProps } from '../protocol'
import { preprocessContent, preprocessHtmlIndentation } from './render/preprocess'
import { sanitizeHtml } from './render/sanitize'
import { ensureEngineCss } from './render/styles'
import { katex, marked } from './render/vendor'

function escHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, ch => {
    if (ch === '&') return '&amp;'
    if (ch === '<') return '&lt;'
    if (ch === '>') return '&gt;'
    if (ch === '"') return '&quot;'
    return '&#39;'
  })
}

function renderStaticMarkdownHtml(source: string): string {
  const raw = String(source || '')
  if (!raw.trim()) return ''
  try {
    const pre = preprocessContent(preprocessHtmlIndentation(raw))
    const parsed = marked?.parse ? marked.parse(pre.text, { gfm: true, breaks: true, async: false }) : pre.text
    let safe = sanitizeHtml(String(parsed || ''), 'baseline')

    if (pre.math.length > 0) {
      safe = safe.replace(/@@MATH_(INLINE|BLOCK)_(\d+)@@/g, (_match, kind, id) => {
        const entry = pre.math[Number(id)]
        const tex = entry ? String(entry.tex || '') : ''
        const displayMode = kind === 'BLOCK'
        if (katex && typeof katex.renderToString === 'function') {
          try {
            const rendered = katex.renderToString(tex, { displayMode, throwOnError: false })
            return displayMode ? `<div class="math-block">${rendered}</div>` : `<span class="math-inline">${rendered}</span>`
          } catch {
            // 数学公式异常时优雅退回可读源码
          }
        }
        return displayMode ? `<pre><code>${escHtml(tex)}</code></pre>` : `<code>${escHtml(tex)}</code>`
      })
    }

    if (pre.mermaid.length > 0) {
      safe = safe.replace(/@@MERMAID_(\d+)@@/g, (_match, id) => {
        const code = pre.mermaid[Number(id)] ?? ''
        return `<pre class="fw-code-block" data-lang="mermaid"><code class="language-mermaid">${escHtml(code)}</code></pre>`
      })
    }

    if (pre.assets.length > 0) {
      safe = safe.replace(/@@ASSET_(\d+)@@/g, (_match, id) => {
        const asset = pre.assets[Number(id)]
        if (!asset) return ''
        return `<span class="hc-asset"><span class="hc-asset-chip">📎 ${escHtml(asset.name)}</span></span>`
      })
    }

    if (pre.noteRefs.length > 0) {
      safe = safe.replace(/@@NOTE_REF_(\d+)@@/g, (_match, id) => {
        const ref = pre.noteRefs[Number(id)]
        if (!ref) return ''
        const label = String(ref.displayText || '').trim() || String(ref.noteId || '').trim() || '引用笔记'
        const badge = ref.faceId ? `<span class="hc-note-ref-badge">${escHtml(ref.faceId)}</span>` : ''
        return `<span class="hc-note-ref">${escHtml(label)}${badge}</span>`
      })
    }

    return safe
  } catch {
    return ''
  }
}

/** 版本历史等只读场景的 Markdown 静态排版预览：复用文本面预处理、KaTeX 与暖纸排版令牌，零副作用渲染。 */
export function MarkdownFaceContentPreview({ content }: FaceContentPreviewProps): React.ReactNode {
  ensureEngineCss()
  const html = React.useMemo(() => renderStaticMarkdownHtml(content), [content])

  if (!html) {
    return (
      <Box sx={{ py: 5, textAlign: 'center', fontSize: 13, color: 'var(--hc-text-subtle)' }}>
        该版本此面暂无正文内容
      </Box>
    )
  }

  return (
    <Box
      className="hc-render"
      sx={{ width: '100%', maxWidth: 760 }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
