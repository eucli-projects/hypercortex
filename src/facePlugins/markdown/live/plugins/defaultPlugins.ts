import type { MarkdownLivePlugin } from '../types'
import { assetPlaceholderPlugin } from './assetPlaceholderPlugin'
import { codeBlockPlugin } from './codeBlockPlugin'
import { coreMarkdownPlugin } from './coreMarkdownPlugin'
import { mathPlugin } from './mathPlugin'
import { mermaidPlugin } from './mermaidPlugin'
import { noteRefPlugin } from './noteRefPlugin'
import { tablePlugin } from './tablePlugin'

/**
 * 默认 Markdown 实时预览插件栈（有序注册）：
 * 块级专属预览（Mermaid、表格、数学块、附件块）先行认领范围，
 * 随后由代码块插件、标准 Markdown AST 插件与双向笔记引用插件接力，互不踩踏。
 */
export function createDefaultMarkdownLivePlugins(): MarkdownLivePlugin[] {
  return [
    mermaidPlugin,
    tablePlugin,
    mathPlugin,
    assetPlaceholderPlugin,
    codeBlockPlugin,
    coreMarkdownPlugin,
    noteRefPlugin,
  ]
}
