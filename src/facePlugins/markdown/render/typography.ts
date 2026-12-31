/* ------------------------------------------------------------------ */
/*  Markdown 编辑态与阅读态共享排版令牌与代码高亮色表（单一事实源）          */
/* ------------------------------------------------------------------ */

const TYPOGRAPHY_STYLE_ID = 'hc-markdown-typography-css'

export const SHARED_MARKDOWN_TYPOGRAPHY_CSS = `
:root{
  --hc-md-font-family:'PingFang SC','Microsoft YaHei',system-ui,-apple-system,'Segoe UI',sans-serif;
  --hc-md-code-font:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,'Cascadia Mono',monospace;
  --hc-md-font-size:15.5px;
  --hc-md-line-height:1.78;
  --hc-md-h1-size:1.72em;
  --hc-md-h2-size:1.4em;
  --hc-md-h3-size:1.18em;
  --hc-md-h4-size:1.05em;
  --hc-md-code-font-size:13.5px;
  --hc-md-code-line-height:1.65;
  --hc-md-code-radius:12px;
  --hc-md-inline-code-radius:5px;
  --hc-md-blockquote-radius:10px;
}

/* 共享代码语法高亮类（编辑态 CodeMirror 与阅读态代码块同源，按代码块正文色自动抬升对比度） */
.hc-tok-keyword{color:color-mix(in srgb, var(--hc-syntax-pink) 72%, var(--hc-code-text));font-weight:600;}
.hc-tok-string{color:color-mix(in srgb, var(--hc-syntax-green) 70%, var(--hc-code-text));}
.hc-tok-number{color:color-mix(in srgb, var(--hc-syntax-orange) 76%, var(--hc-code-text));}
.hc-tok-bool{color:color-mix(in srgb, var(--hc-syntax-purple) 74%, var(--hc-code-text));font-weight:600;}
.hc-tok-comment{color:var(--hc-code-muted);font-style:italic;}
.hc-tok-function{color:color-mix(in srgb, var(--hc-syntax-sky) 74%, var(--hc-code-text));}
.hc-tok-type{color:color-mix(in srgb, var(--hc-syntax-amber) 76%, var(--hc-code-text));}
.hc-tok-property{color:color-mix(in srgb, var(--hc-syntax-teal) 72%, var(--hc-code-text));}
.hc-tok-variable{color:var(--hc-code-text);}
.hc-tok-operator{color:color-mix(in srgb, var(--hc-syntax-sky) 64%, var(--hc-code-text));}
.hc-tok-tag{color:color-mix(in srgb, var(--hc-syntax-red) 74%, var(--hc-code-text));font-weight:600;}
.hc-tok-attr{color:color-mix(in srgb, var(--hc-syntax-amber) 74%, var(--hc-code-text));}
.hc-tok-meta{color:color-mix(in srgb, var(--hc-syntax-purple) 74%, var(--hc-code-text));}
.hc-tok-regexp{color:color-mix(in srgb, var(--hc-syntax-red) 74%, var(--hc-code-text));}
`

export function ensureSharedMarkdownTypographyCss() {
  if (typeof document === 'undefined') return
  if (document.getElementById(TYPOGRAPHY_STYLE_ID)) return
  const el = document.createElement('style')
  el.id = TYPOGRAPHY_STYLE_ID
  el.textContent = SHARED_MARKDOWN_TYPOGRAPHY_CSS
  document.head.appendChild(el)
}
