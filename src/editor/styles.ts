import { ensureSharedMarkdownTypographyCss } from '../facePlugins/markdown/render/typography'

/** 编辑器样式（自注入，不依赖外部 CSS 文件） */

/* ================================================================== */
/*  HyperCodeMirror (CM6) 编辑器样式                                    */
/* ================================================================== */

const CM6_STYLE_ID = 'hc-cm6-editor-css'

export const HYPER_CM6_EDITOR_CSS = `
/* 容器 */
.hc-cm6-editor-container{
  position:relative;
  width:100%;
  --hc-editor-bg:var(--hc-surface);
}
.hc-cm6-editor-container > div{min-height:inherit;}

/* CodeMirror 本体（与阅读态共享同一套排版令牌） */
.hc-cm6-editor-container .cm-editor{
  background:transparent;
  outline:none;
  min-height:inherit;
  border-radius:12px;
}
.hc-cm6-editor-container .cm-scroller{
  font-family:var(--hc-md-font-family);
  font-size:var(--hc-md-font-size);
  line-height:var(--hc-md-line-height);
  color:var(--hc-text);
  caret-color:var(--hc-primary);
  padding:4px 0;
}
.hc-cm6-editor-container .cm-content{
  padding:0;
  position:relative;
  z-index:1;
}
/* 换行模式下允许内容收缩回编辑器宽度，保证宽图片与块级预览按容器宽度正确缩放。 */
.hc-cm6-editor-container .cm-content.cm-lineWrapping{
  min-width:0;
}
.hc-cm6-editor-container .cm-line{
  padding:1px 0;
}
.hc-cm6-editor-container .cm-gutters{
  background:transparent;
  border-right:none;
  color:var(--hc-text-subtle);
}

/* 选区层与光标层置于内容背景之上，杜绝深色代码块或引用块遮盖选区与光标导致隐身。 */
.hc-cm6-editor-container .cm-selectionLayer{
  z-index:2 !important;
  pointer-events:none;
}
.hc-cm6-editor-container .cm-cursorLayer{
  z-index:3 !important;
  pointer-events:none;
}
.hc-cm6-editor-container .cm-selectionBackground{
  background:color-mix(in srgb, var(--hc-primary) 26%, transparent) !important;
  border-radius:3px;
}
.hc-cm6-editor-container .cm-content ::selection{
  background:color-mix(in srgb, var(--hc-primary) 26%, transparent);
}
.hc-cm6-editor-container .cm-cursor,
.hc-cm6-editor-container .cm-cursor-primary{
  border-left:2px solid var(--hc-primary) !important;
  margin-left:-1px;
}
.hc-cm6-editor-container .cm-dropCursor{
  border-left:2px solid var(--hc-primary);
}

/* 纯代码编辑器（HTML 面等） */
.hc-cm6-editor-container.hc-cm6-code .cm-scroller{
  font-family:var(--hc-md-code-font);
  font-size:13px;
  line-height:1.6;
  color:var(--hc-text);
  padding:8px 10px;
}
.hc-cm6-editor-container.hc-cm6-code .cm-activeLine,
.hc-cm6-editor-container.hc-cm6-code .cm-activeLineGutter{
  background:var(--hc-surface-soft);
}

/* Live Preview 块级组件（自然融入正文，不用 margin 避免 CM6 高度映射漂移） */
.hc-cm6-preview{
  position:relative;
  display:flow-root;
  background:transparent;
  border:none;
  box-shadow:none;
  margin:0;
  padding:6px 0;
}
.hc-cm6-preview-actions{
  position:absolute;
  top:10px;
  right:8px;
  z-index:4;
  display:flex;
  gap:6px;
}
.hc-cm6-preview-action-btn{
  height:24px;
  padding:0 10px;
  border-radius:999px;
  border:0;
  background:var(--hc-surface-soft);
  color:var(--hc-text-muted);
  font-size:12px;
  line-height:1;
  font-weight:700;
  cursor:pointer;
  user-select:none;
  -webkit-user-select:none;
  backdrop-filter:blur(6px);
  -webkit-backdrop-filter:blur(6px);
}
.hc-cm6-preview-action-btn:hover{
  background:var(--hc-surface-muted);
  color:var(--hc-text);
}
.hc-cm6-preview-action-btn:active{
  transform:translateY(1px);
}
.hc-cm6-preview .hc-render table{display:table;}
.hc-cm6-preview .hc-render > *:first-child{margin-top:0;}
.hc-cm6-preview .hc-render > *:last-child{margin-bottom:0;}

/* 行内附件预览胶囊 */
.hc-cm6-inline-preview{
  display:inline-flex;
  align-items:center;
  vertical-align:middle;
  padding:0 2px;
}
.hc-cm6-inline-preview .hc-render{
  display:inline-flex;
  align-items:center;
}

/* 标题行（整行排版稳定，展开/收起 # 标记时不发生字号跳变） */
.hc-cm6-markdown .cm-hc-heading-line{
  font-weight:700;
  color:var(--hc-text);
  line-height:1.35;
}
.hc-cm6-markdown .cm-hc-h1-line{
  font-size:var(--hc-md-h1-size);
  padding-top:12px;
  padding-bottom:6px;
}
.hc-cm6-markdown .cm-hc-h2-line{
  font-size:var(--hc-md-h2-size);
  padding-top:10px;
  padding-bottom:4px;
}
.hc-cm6-markdown .cm-hc-h3-line{
  font-size:var(--hc-md-h3-size);
  padding-top:8px;
  padding-bottom:3px;
}
.hc-cm6-markdown .cm-hc-h4-line{
  font-size:var(--hc-md-h4-size);
  font-weight:600;
  padding-top:6px;
  padding-bottom:2px;
}

/* 行内格式与语法符号（全部取自主题变量，亮暗预设一致清晰） */
.hc-cm6-markdown .cm-hc-syntax-mark{
  color:var(--hc-text-subtle);
  font-weight:400;
  opacity:0.72;
}
.hc-cm6-markdown .cm-hc-bold{
  font-weight:700;
  color:var(--hc-text);
}
.hc-cm6-markdown .cm-hc-italic{
  font-style:italic;
}
.hc-cm6-markdown .cm-hc-strikethrough{
  text-decoration:line-through;
  color:var(--hc-text-subtle);
}
.hc-cm6-markdown .cm-hc-inline-code{
  font-family:var(--hc-md-code-font);
  font-size:0.88em;
  background:var(--hc-primary-soft);
  color:var(--hc-primary);
  padding:1px 5px;
  border-radius:var(--hc-md-inline-code-radius);
}
.hc-cm6-markdown .cm-hc-inline-math{
  display:inline-block;
  vertical-align:baseline;
  white-space:nowrap;
}
.hc-cm6-markdown .cm-hc-link-text{
  color:var(--hc-primary);
  text-decoration:underline;
  text-underline-offset:3px;
}
.hc-cm6-markdown .cm-hc-link-url{
  color:var(--hc-text-subtle);
  font-size:0.9em;
}
.hc-cm6-markdown .cm-hc-image-alt{
  color:var(--hc-text-muted);
  background:var(--hc-surface-soft);
  padding:1px 6px;
  border-radius:6px;
  font-size:0.92em;
}

/* 引用块行（多行连续整块卡片 + 左侧强调指示条，与阅读态同源） */
.hc-cm6-markdown .cm-hc-blockquote-line{
  padding:2px 14px;
  background:var(--hc-primary-soft);
  border-left:3px solid var(--hc-primary);
  border-radius:0;
  color:var(--hc-text-muted);
}
.hc-cm6-markdown .cm-hc-blockquote-first{
  padding-top:8px;
  border-top-right-radius:var(--hc-md-blockquote-radius);
}
.hc-cm6-markdown .cm-hc-blockquote-last{
  padding-bottom:8px;
  border-bottom-right-radius:var(--hc-md-blockquote-radius);
}
.hc-cm6-markdown .cm-hc-blockquote-marker{
  color:var(--hc-primary);
  font-weight:700;
}

/* 列表与交互任务清单 */
.hc-cm6-markdown .cm-hc-list-marker{
  color:var(--hc-primary);
  font-weight:700;
}
.hc-cm6-markdown .cm-hc-bullet{
  color:var(--hc-primary);
  font-weight:700;
  user-select:none;
}
.hc-cm6-markdown .cm-hc-task-wrap{
  display:inline-flex;
  align-items:center;
  vertical-align:middle;
  margin-right:6px;
}
.hc-cm6-markdown .cm-hc-task-checkbox{
  width:15px;
  height:15px;
  margin:0;
  accent-color:var(--hc-primary);
  cursor:pointer;
}
.hc-cm6-markdown .cm-hc-task-done{
  text-decoration:line-through;
  color:var(--hc-text-subtle);
}

/* 水平分割线组件 */
.hc-cm6-markdown .cm-hc-hr-widget{
  display:inline-block;
  width:100%;
  height:2px;
  vertical-align:middle;
  border-radius:999px;
  background:var(--hc-surface-muted);
}

/* 代码块原地编辑卡片（顶部语言复制栏 + 高亮正文行 + 底部圆角收口，零跳变） */
.hc-cm6-markdown .cm-hc-code-header{
  display:flex;
  align-items:center;
  justify-content:space-between;
  padding:7px 12px 5px 14px;
  margin-top:6px;
  background:var(--hc-code-bg);
  border-radius:var(--hc-md-code-radius) var(--hc-md-code-radius) 0 0;
  user-select:none;
  -webkit-user-select:none;
}
.hc-cm6-markdown .cm-hc-code-lang{
  font-family:var(--hc-md-code-font);
  font-size:11.5px;
  font-weight:700;
  letter-spacing:0.04em;
  text-transform:uppercase;
  color:var(--hc-code-muted);
}
.hc-cm6-markdown .cm-hc-code-copy-btn{
  border:0;
  border-radius:999px;
  padding:3px 10px;
  background:var(--hc-code-control-bg);
  color:var(--hc-code-text);
  font-family:var(--hc-md-font-family);
  font-size:11.5px;
  font-weight:600;
  line-height:1.3;
  cursor:pointer;
  transition:background-color 140ms ease,color 140ms ease;
}
.hc-cm6-markdown .cm-hc-code-copy-btn:hover{
  background:color-mix(in srgb, var(--hc-code-text) 16%, transparent);
}
.hc-cm6-markdown .cm-hc-code-copy-btn[data-state="ok"]{
  color:var(--hc-success);
}
.hc-cm6-markdown .cm-hc-code-copy-btn[data-state="fail"]{
  color:var(--hc-danger);
}
.hc-cm6-markdown .cm-hc-code-line{
  box-sizing:border-box;
  font-family:var(--hc-md-code-font);
  font-size:var(--hc-md-code-font-size);
  line-height:var(--hc-md-code-line-height);
  background:var(--hc-code-bg);
  color:var(--hc-code-text);
  padding:1px 14px;
}
.hc-cm6-markdown .cm-hc-code-fence-line{
  color:var(--hc-code-muted);
}
.hc-cm6-markdown .cm-hc-code-fence-close,
.hc-cm6-markdown .cm-hc-code-line-last{
  border-radius:0 0 var(--hc-md-code-radius) var(--hc-md-code-radius);
  padding-bottom:10px;
  margin-bottom:6px;
}
.hc-cm6-markdown .cm-hc-code-footer{
  height:10px;
  background:var(--hc-code-bg);
  border-radius:0 0 var(--hc-md-code-radius) var(--hc-md-code-radius);
  margin-bottom:6px;
}

/* HTML 面轻量高亮（供 HTML 代码编辑器保留复用） */
.cm-hc-html-bracket{color:var(--hc-text-subtle);}
.cm-hc-html-tag{color:var(--hc-syntax-red);font-weight:800;}
.cm-hc-html-attr{color:var(--hc-syntax-amber);font-weight:700;}
.cm-hc-html-operator{color:var(--hc-text-subtle);}
.cm-hc-html-value{color:var(--hc-syntax-green);}
.cm-hc-html-string{color:var(--hc-syntax-purple);}
.cm-hc-html-entity{color:var(--hc-syntax-sky);}
.cm-hc-html-doctype{color:var(--hc-syntax-amber);font-weight:800;}
.cm-hc-html-comment{color:var(--hc-text-subtle);font-style:italic;}

.cm-hc-js-keyword{color:var(--hc-syntax-pink);font-weight:800;}
.cm-hc-js-fn{color:var(--hc-syntax-sky);font-weight:800;}
.cm-hc-js-builtin{color:var(--hc-syntax-teal);font-weight:800;}
.cm-hc-js-number{color:var(--hc-syntax-orange);}
.cm-hc-js-string{color:var(--hc-syntax-purple);}
.cm-hc-js-comment{color:var(--hc-text-subtle);font-style:italic;}

.cm-hc-css-atrule{color:var(--hc-syntax-purple);font-weight:800;}
.cm-hc-css-prop{color:var(--hc-syntax-sky);font-weight:800;}
.cm-hc-css-value{color:var(--hc-syntax-orange);}
.cm-hc-css-string{color:var(--hc-syntax-green);}
.cm-hc-css-comment{color:var(--hc-text-subtle);font-style:italic;}

/* 占位符 */
.hc-cm6-editor-container .cm-placeholder{
  color:var(--hc-text-subtle);
}
`

export function ensureHyperCodeMirrorEditorStyles() {
  ensureSharedMarkdownTypographyCss()
  if (typeof document === 'undefined') return
  const existing = document.getElementById(CM6_STYLE_ID)
  if (existing) {
    if (existing.textContent !== HYPER_CM6_EDITOR_CSS) existing.textContent = HYPER_CM6_EDITOR_CSS
    return
  }
  const el = document.createElement('style')
  el.id = CM6_STYLE_ID
  el.textContent = HYPER_CM6_EDITOR_CSS
  document.head.appendChild(el)
}
