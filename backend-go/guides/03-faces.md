# 多面结构与各面写作规范

在 HyperCortex 中，一篇笔记不是单一文件，而是由一个或多个「面（Face）」组成的容器。不同面适合不同的信息表达方式，彼此共享同一篇笔记的标题、标签、目录与版本快照。

## 1. 通用约束

- **同类型唯一**：同一篇笔记内，每种面类型（`kind`）最多只能有 **1 个面**。额外文字请合并进已有面，或使用其他面类型。
- **面顺序（`faceOrder`）**：决定桌面端切换标签时的展示顺序，可通过 `hyp face order` 调整。
- **实时自省**：运行 `hyp face kinds -r <仓库id>` 可随时获取当前运行版本支持的全部面类型及完整设置项声明。

## 2. 四种内置面详解

### 2.1 文本面（`kind: "markdown"`）

- **默认标识**：`faceId: "text"`，文件 `text.md`
- **能力**：可编辑、参与全文搜索、支持预览与占位符渲染
- **适用场景**：长文笔记、规范文档、研究记录、带图片/附件与公式的结构化文字
- **设置项**：无额外显示设置

### 2.2 网页面（`kind: "html"`）

- **默认标识**：`faceId: "html"`，文件 `html-view.html`
- **能力**：可编辑、iframe 独立预览、支持提取正文中的 `[[note_id=...]]` 引用；**不参与正文关键词全文搜索**（标题/标签/简介仍可搜索）
- **适用场景**：交互式演示页、富排版看板、可视化图表、单页 HTML 报告
- **可用设置项（`settings`）**：
  - `displayMode`（枚举，默认 `"fixed-fit"`）：
    - `"natural"`：自然撑开，iframe 高度随内容自动伸展，由外层页面滚动；
    - `"fit-window"`：铺满当前窗口区域，内容在 iframe 内部独立滚动；
    - `"fixed-fit"`：以 1280×900 固定视口渲染并自动缩放，完整可见。
  - `fixedScale`（数值，`0.25..2`，步进 `0.01`，默认 `0.95`）：仅在 `fixed-fit` 模式下生效的缩放比例。

### 2.3 思维导图面（`kind: "mindmap"`）

- **默认标识**：`faceId: "mindmap"`，文件 `mindmap.json`
- **能力**：可编辑、参与全文搜索（遍历所有节点文本）、支持从节点文本提取 `[[note_id=...]]` 引用
- **内容格式**：紧凑 JSON 节点树，每个节点包含 `data.text` 与 `children` 数组：

```json
{
  "data": { "text": "中心主题" },
  "children": [
    {
      "data": { "text": "分支一" },
      "children": [
        { "data": { "text": "关联参考 [[note_id=20261205204103396]]" }, "children": [] }
      ]
    },
    { "data": { "text": "分支二" }, "children": [] }
  ]
}
```

- **可用设置项（`settings`）**：
  - `layout`（枚举，默认 `"logicalStructure"`）：`"logicalStructure"`（逻辑结构图，从左向右发散）、`"mindMap"`（思维导图）、`"organizationStructure"`（组织结构图）、`"timeline"`（时间轴）、`"fishbone"`（鱼骨图）。
  - `theme`（枚举，默认 `"default"`）：`"default"`（默认）、`"dark"`（暗色）。
  - `rainbowLines`（枚举，默认 `"on"`）：`"on"`（开启，按一级分支自动彩色区分连线）、`"off"`（关闭）。
  - `scale`（数值，`0.2..4`，步进 `0.1`，默认 `1.0`）：打开该面时的默认缩放。

### 2.4 列表面（`kind: "list"`）

- **默认标识**：`faceId: "list"`，文件 `list.json`
- **能力**：可编辑、参与全文搜索（遍历所有一级条目与二级子项正文）、支持从中提取 `[[note_id=...]]` 引用
- **适用场景**：待办与灵感清单、两级分组条目梳理、支持柔色色标分类与条内滚动的长条笔记
- **内容格式**：紧凑 v1 JSON 结构，严格最多两级嵌套（一级条目 `items` + 二级子项 `children`）：

```json
{
  "version": 1,
  "items": [
    {
      "id": "li_1",
      "text": "一级条目内容",
      "tone": "clay",
      "expanded": true,
      "children": [
        { "id": "lc_1", "text": "二级子项内容", "tone": "none", "collapsed": false }
      ]
    }
  ]
}
```

- **可用设置项（`settings`）**：
  - `maxVisibleLines`（数值，`3..100`，步进 `1`，默认 `20`）：单个条目正文超过该行数后开启条内自定义滚动。
