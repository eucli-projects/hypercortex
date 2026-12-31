import { HighlightStyle, LanguageDescription, type LanguageSupport } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { highlightTree, tagHighlighter, tags } from '@lezer/highlight'

export type HighlightedToken = {
  text: string
  className: string
}

const TOKEN_RULES = [
  { tag: [tags.keyword, tags.controlKeyword, tags.definitionKeyword, tags.moduleKeyword, tags.modifier], class: 'hc-tok-keyword' },
  { tag: [tags.string, tags.special(tags.string), tags.character], class: 'hc-tok-string' },
  { tag: [tags.number, tags.integer, tags.float], class: 'hc-tok-number' },
  { tag: [tags.bool, tags.null, tags.atom, tags.self], class: 'hc-tok-bool' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment], class: 'hc-tok-comment' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], class: 'hc-tok-function' },
  { tag: [tags.typeName, tags.className, tags.namespace, tags.macroName], class: 'hc-tok-type' },
  { tag: [tags.propertyName, tags.definition(tags.propertyName)], class: 'hc-tok-property' },
  { tag: [tags.operator, tags.compareOperator, tags.logicOperator, tags.arithmeticOperator], class: 'hc-tok-operator' },
  { tag: [tags.tagName, tags.angleBracket], class: 'hc-tok-tag' },
  { tag: [tags.attributeName], class: 'hc-tok-attr' },
  { tag: [tags.meta, tags.annotation, tags.processingInstruction], class: 'hc-tok-meta' },
  { tag: [tags.regexp], class: 'hc-tok-regexp' },
]

/** CodeMirror 6 编辑器内代码块语义高亮样式（与阅读态共用同一组 .hc-tok-* 类）。 */
export const HC_CODE_HIGHLIGHT_STYLE = HighlightStyle.define(TOKEN_RULES)

const READ_HIGHLIGHTER = tagHighlighter(TOKEN_RULES)

const languageSupportCache = new Map<string, Promise<LanguageSupport | null>>()

function normalizeLangName(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^language-|^lang-/, '')
  const aliases: Record<string, string> = {
    js: 'javascript',
    jsx: 'jsx',
    ts: 'typescript',
    tsx: 'tsx',
    py: 'python',
    rb: 'ruby',
    sh: 'shell',
    bash: 'shell',
    zsh: 'shell',
    yml: 'yaml',
    md: 'markdown',
    cs: 'csharp',
    'c#': 'csharp',
    'c++': 'cpp',
    rs: 'rust',
    golang: 'go',
  }
  return aliases[cleaned] || cleaned
}

function loadLanguageSupport(lang: string): Promise<LanguageSupport | null> {
  const key = normalizeLangName(lang)
  if (!key) return Promise.resolve(null)
  const cached = languageSupportCache.get(key)
  if (cached) return cached

  const desc = LanguageDescription.matchLanguageName(languages, key, true)
  if (!desc) {
    const empty = Promise.resolve(null)
    languageSupportCache.set(key, empty)
    return empty
  }

  const pending = desc.load().catch(() => null)
  languageSupportCache.set(key, pending)
  return pending
}

/**
 * 使用与编辑器同源的 Lezer 语法解析器对代码片段生成词法高亮切片。
 * 保证输出片段拼接后与输入代码逐字符完全一致，不改动任何文本或换行。
 */
export async function highlightCodeSnippet(code: string, lang: string): Promise<HighlightedToken[]> {
  const source = String(code ?? '')
  if (!source) return []
  const support = await loadLanguageSupport(lang)
  if (!support) return [{ text: source, className: '' }]

  const tree = support.language.parser.parse(source)
  const tokens: HighlightedToken[] = []
  let cursor = 0

  highlightTree(tree, READ_HIGHLIGHTER, (from, to, classes) => {
    if (from > cursor) {
      tokens.push({ text: source.slice(cursor, from), className: '' })
    }
    if (to > from) {
      tokens.push({ text: source.slice(from, to), className: classes })
    }
    cursor = Math.max(cursor, to)
  })

  if (cursor < source.length) {
    tokens.push({ text: source.slice(cursor), className: '' })
  }
  return tokens
}

/**
 * 为阅读态 `<pre><code>` 注入与编辑态一致的 Lezer 语义高亮。
 * 原样保留 `code.textContent`，不破坏复制按钮或外部读取。
 */
export async function highlightCodeElement(codeEl: HTMLElement, lang: string): Promise<void> {
  const source = String(codeEl.textContent ?? '')
  if (!source || !lang) return
  const tokens = await highlightCodeSnippet(source, lang)
  if (!tokens.length || tokens.every(t => !t.className)) return
  if (!codeEl.isConnected) return
  // 二次校验防止异步加载期间内容已被外部替换。
  if (String(codeEl.textContent ?? '') !== source) return

  const frag = document.createDocumentFragment()
  for (const token of tokens) {
    if (!token.className) {
      frag.appendChild(document.createTextNode(token.text))
      continue
    }
    const span = document.createElement('span')
    span.className = token.className
    span.textContent = token.text
    frag.appendChild(span)
  }
  codeEl.textContent = ''
  codeEl.appendChild(frag)
}
