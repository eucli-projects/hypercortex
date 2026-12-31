import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { syntaxHighlighting } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import type { Extension, Text } from '@codemirror/state'
import { HC_CODE_HIGHLIGHT_STYLE } from './codeHighlight'

/** 交由 Mermaid 预览插件接管的围栏语言集合（代码块插件自动让位）。 */
export const MERMAID_FENCE_LANGS = new Set(['mermaid', 'flowchart', 'graph'])

export type FencedCodeMeta = {
  lang: string
  startLine: number
  endLine: number
  closed: boolean
  code: string
}

/**
 * 从 Lezer FencedCode 节点范围提取围栏元信息：
 * 精确识别开围栏语言、是否闭合与纯代码正文，供代码块插件与 Mermaid 插件共用单源。
 */
export function inspectFencedCodeNode(doc: Text, from: number, to: number): FencedCodeMeta {
  const startLineObj = doc.lineAt(from)
  const endLineObj = doc.lineAt(Math.max(from, to - 1))
  const openText = startLineObj.text.trim()
  const openMatch = /^(`{3,}|~{3,})\s*([^\s`~]*)/.exec(openText)
  const markerChar = openMatch?.[1]?.[0] || '`'
  const markerLen = openMatch?.[1]?.length || 3
  const lang = String(openMatch?.[2] || '').trim().toLowerCase()

  let closed = false
  if (endLineObj.number > startLineObj.number) {
    const closeText = endLineObj.text.trim()
    if (closeText.length >= markerLen && closeText.split('').every(ch => ch === markerChar)) {
      closed = true
    }
  }

  const bodyStartLine = startLineObj.number + 1
  const bodyEndLine = closed ? endLineObj.number - 1 : endLineObj.number
  let code = ''
  if (bodyStartLine <= bodyEndLine) {
    const bodyFrom = doc.line(bodyStartLine).from
    const bodyTo = doc.line(bodyEndLine).to
    code = doc.sliceString(bodyFrom, bodyTo)
  }

  return {
    lang,
    startLine: startLineObj.number,
    endLine: endLineObj.number,
    closed,
    code,
  }
}

/** CodeMirror 6 官方 Markdown（含 GFM + 嵌套代码块多语言高亮）语言扩展。 */
export function createMarkdownLanguageExtension(): Extension {
  return [
    markdown({ base: markdownLanguage, codeLanguages: languages }),
    syntaxHighlighting(HC_CODE_HIGHLIGHT_STYLE),
  ]
}
