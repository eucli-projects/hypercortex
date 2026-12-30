import { registerTopic } from '../engine/registry.mjs'
import { createPngBuffer } from '../engine/png.mjs'
import {
  addFavoriteFolder,
  addFavoriteRef,
  extractFaceRefs,
  mergeAssetIndex,
  readFavoritesDoc,
  rebuildNoteIndexes,
  requirePrimaryRepo,
  syntheticId,
  writeAssetFile,
  writeFavoritesDoc,
  writeNotePackage,
  writeRepoIdentity,
  writeTrashNotePackage,
} from '../engine/repo-io.mjs'

const ASSET_COLOR = [66, 133, 244, 255]

function mindmapNode(text, children = []) {
  return { data: { text }, children }
}

function buildShowcaseMindmapDocument(prefix, noteHtml) {
  return mindmapNode(`多面能力演示（${prefix}）`, [
    mindmapNode('一、核心架构与多面体系', [
      mindmapNode('笔记包与多面共存', [
        mindmapNode('文本面与导图面共存'),
        mindmapNode('HTML 面独立沙箱渲染'),
        mindmapNode('清单面临时展开态与宿主缓存', [
          mindmapNode('不污染持久化笔记正文'),
          mindmapNode('阅读与编辑切换零闪烁恢复'),
        ]),
      ]),
      mindmapNode('前端与侧车协作', [
        mindmapNode('Go 侧车单一事实源管理'),
        mindmapNode('WebSocket 增量同步与版本锁'),
        mindmapNode('资产池统一哈希去重与索引'),
      ]),
      mindmapNode('扩展面插件协议', [
        mindmapNode('同级面插件目录导入隔离'),
        mindmapNode('统一引用提取与搜索索引声明'),
      ]),
    ]),
    mindmapNode('二、双链引用与关联检索', [
      mindmapNode('跨面双向链接', [
        mindmapNode(`引用：[[note_id=${noteHtml}|face=text|title=HTML 与素材演示]]`),
        mindmapNode('导图节点内直接渲染引用徽标'),
        mindmapNode('阅读态单击跳转，编辑态 Ctrl+点击'),
      ]),
      mindmapNode('全文与关系图谱', [
        mindmapNode('局部关系图谱快速定位上下文'),
        mindmapNode('全局知识网络支持按标签筛选'),
        mindmapNode('反向引用列表实时更新'),
      ]),
      mindmapNode('收藏夹与多维组织', [
        mindmapNode('嵌套收藏夹树状管理'),
        mindmapNode('拖拽排序与跨夹归档'),
      ]),
    ]),
    mindmapNode('三、思维导图视角与平滑导航', [
      mindmapNode('方向键选区平滑跟随', [
        mindmapNode('舒适区内切换节点保持镜头静止'),
        mindmapNode('逼近视口边缘或越界时平滑滑动拉回', [
          mindmapNode('临界阻尼弹簧无过冲停稳'),
          mindmapNode('连续快按方向键无缝保留动量续接'),
        ]),
        mindmapNode('顶部安全边距自动避开悬浮工具条'),
      ]),
      mindmapNode('阅读态与编辑态统一浏览', [
        mindmapNode('阅读态支持方向键游走与高亮焦点'),
        mindmapNode('阅读态单击节点设为起点，严格屏蔽编辑键'),
        mindmapNode('回到中心按钮同样平滑滑回根节点'),
      ]),
      mindmapNode('多输入平滑协同', [
        mindmapNode('鼠标滚轮对数平滑缩放'),
        mindmapNode('左键或右键拖动画布立即接管控制权'),
        mindmapNode('阅读与编辑模式切换精准还原视角'),
      ]),
    ]),
    mindmapNode('四、主题配色与视觉层次', [
      mindmapNode('应用预设实时联动', [
        mindmapNode('暖石默认浅色画布告别刺眼纯白'),
        mindmapNode('暗色导图沿用当前预设深色色阶'),
        mindmapNode('悬浮顶栏与工具条统一取色'),
      ]),
      mindmapNode('无线条层级设计', [
        mindmapNode('通过柔和背景色阶区分层级'),
        mindmapNode('悬停与选中态提供清晰焦点边框'),
      ]),
      mindmapNode('彩虹分支与多布局', [
        mindmapNode('左右平衡思维导图与逻辑结构图'),
        mindmapNode('组织架构图、时间轴与鱼骨图切换'),
      ]),
    ]),
    mindmapNode('五、多媒体素材与附件预览', [
      mindmapNode('节点内嵌富内容展示', [
        mindmapNode('图片缩略图与灯箱图集浏览'),
        mindmapNode('视频卡片与内联音频控件'),
        mindmapNode('仅当前编辑节点退回原始文本'),
      ]),
      mindmapNode('剪贴板与批量导入', [
        mindmapNode('原生粘贴图片自动上传并登记资源'),
        mindmapNode('桌面端零额外剪贴板权限弹窗'),
      ]),
    ]),
    mindmapNode('六、离线可靠与工程质量保障', [
      mindmapNode('数据演进与可逆安全', [
        mindmapNode('迁移账本严格把关数据版本升级'),
        mindmapNode('回收站保留原路径支持一键还原', [
          mindmapNode('笔记包与派生索引一致性校验'),
          mindmapNode('损坏样本隔离拦截与清晰报错'),
        ]),
      ]),
      mindmapNode('自动化验证体系', [
        mindmapNode('纯函数单元测试与行为契约测试'),
        mindmapNode('造数脚本确定性逐字节复现'),
        mindmapNode('热重载本地隔离预览快速迭代'),
      ]),
    ]),
  ])
}

function buildShowcaseNotes(context) {
  const prefix = context.batchPrefix
  const notePrimary = syntheticId(context, 'show', 1)
  const noteFaces = syntheticId(context, 'show', 2)
  const noteHtml = syntheticId(context, 'show', 3)

  const primaryMarkdown = `# 欢迎使用 HyperCortex

这是一篇由 eucli-testdata 生成的演示笔记（批次 ${prefix}）。

## 关联阅读

- [[note_id=${noteFaces}|face=text|title=多面能力演示]]
- [[note_id=${noteHtml}|face=text|title=HTML 与素材演示]]

> 所有路径与名称均为合成占位，不对应宿主机真实目录。
`

  const facesMarkdown = `## 文本面与思维导图面

本篇同时包含文本面与思维导图面，用于验收多面文档的读取与搜索。

- [[note_id=${notePrimary}|face=text|title=欢迎使用 HyperCortex]]

思维导图中的节点同样可以引用其他笔记。
`

  const mindmapDocument = buildShowcaseMindmapDocument(prefix, noteHtml)

  const htmlMarkdown = `## HTML 与素材演示

本篇同时包含文本面与 HTML 面，并引用主笔记。

[[note_id=${notePrimary}|face=text|title=欢迎使用 HyperCortex]]
`

  const htmlDocument = `<!doctype html>
<html lang="zh-CN">
  <head><meta charset="utf-8"><title>HTML 面演示</title></head>
  <body>
    <article>
      <h1>HTML 面演示</h1>
      <p>批次 ${prefix}：该页面由测试数据生成器写入。</p>
      <p>关联主笔记：[[note_id=${notePrimary}|face=text|title=欢迎使用 HyperCortex]]</p>
    </article>
  </body>
</html>
`

  return { notePrimary, noteFaces, noteHtml, primaryMarkdown, facesMarkdown, mindmapDocument, htmlMarkdown, htmlDocument }
}

export const knowledgeShowcaseTopic = {
  name: 'knowledge-showcase',
  category: 'curated',
  description: '多实体完整演示态：多篇互引笔记、思维导图与 HTML 面、收藏夹、PNG 素材与可恢复回收站记录',
  standaloneRaw: false,
  generate(context) {
    const repo = requirePrimaryRepo(context.outDir)
    writeRepoIdentity(context.outDir, {
      id: repo.id,
      title: '展示知识库',
      createdAtMs: repo.createdAtMs,
    })

    const prefix = context.batchPrefix
    const notes = buildShowcaseNotes(context)
    const now = context.baseTimeMs
    const refsContribution =
      extractFaceRefs('markdown', notes.primaryMarkdown).length +
      extractFaceRefs('markdown', notes.facesMarkdown).length +
      extractFaceRefs('mindmap', JSON.stringify(notes.mindmapDocument)).length +
      extractFaceRefs('markdown', notes.htmlMarkdown).length +
      extractFaceRefs('html', notes.htmlDocument).length

    const assetId = syntheticId(context, 'asset', 1)
    const assetBuffer = createPngBuffer({ width: 1, height: 1, color: ASSET_COLOR })
    const assetEntry = writeAssetFile(context, repo.id, {
      assetId,
      ext: 'png',
      buffer: assetBuffer,
      sourceName: `展示图片-${prefix}.png`,
      displayName: `展示图片（${prefix}）`,
      tags: ['展示', '素材'],
      timestamps: now,
    })
    mergeAssetIndex(context, repo.id, [assetEntry])

    const writtenNotes = [
      writeNotePackage(context, repo.id, {
        id: notes.notePrimary,
        title: `欢迎使用 HyperCortex（${prefix}）`,
        description: '展示知识库的主笔记，演示 Markdown 引用关系。',
        tags: ['展示', '入门'],
        createdAtMs: now,
        updatedAtMs: now,
        faces: [
          { id: 'text', kind: 'markdown', title: '文本面', file: 'text.md', content: notes.primaryMarkdown },
        ],
      }),
      writeNotePackage(context, repo.id, {
        id: notes.noteFaces,
        title: `多面能力演示（${prefix}）`,
        description: '同一篇笔记内的文本面与思维导图面。',
        tags: ['展示', '多面'],
        createdAtMs: now,
        updatedAtMs: now,
        faces: [
          { id: 'text', kind: 'markdown', title: '文本面', file: 'text.md', content: notes.facesMarkdown },
          {
            id: 'mindmap',
            kind: 'mindmap',
            title: '思维导图面',
            file: 'mindmap.json',
            content: `${JSON.stringify(notes.mindmapDocument, null, 2)}\n`,
          },
        ],
      }),
      writeNotePackage(context, repo.id, {
        id: notes.noteHtml,
        title: `HTML 与素材演示（${prefix}）`,
        description: '同一篇笔记内的文本面与 HTML 面，并携带图片素材引用。',
        tags: ['展示', '素材'],
        createdAtMs: now,
        updatedAtMs: now,
        resources: [
          { assetId, ext: 'png', kind: 'image', mime: 'image/png', name: `展示图片（${prefix}）` },
        ],
        faces: [
          { id: 'text', kind: 'markdown', title: '文本面', file: 'text.md', content: notes.htmlMarkdown },
          {
            id: 'html',
            kind: 'html',
            title: 'HTML 面',
            file: 'html-view.html',
            content: notes.htmlDocument,
          },
        ],
      }),
    ]

    const favorites = readFavoritesDoc(context, repo.id)
    const featuredFolderId = `fav-${prefix}-featured`
    const readingFolderId = `fav-${prefix}-reading`
    addFavoriteFolder(context, favorites, {
      id: featuredFolderId,
      title: `精选笔记（${prefix}）`,
      description: '演示收藏夹：直接收藏的笔记与子收藏夹。',
    })
    addFavoriteFolder(context, favorites, {
      id: readingFolderId,
      title: `扩展阅读（${prefix}）`,
      description: '演示收藏夹：跨笔记的引用集合。',
    })
    addFavoriteRef(context, favorites, { folderId: 'root', kind: 'folder', targetId: featuredFolderId })
    addFavoriteRef(context, favorites, { folderId: 'root', kind: 'folder', targetId: readingFolderId })
    addFavoriteRef(context, favorites, { folderId: featuredFolderId, kind: 'note', targetId: notes.notePrimary })
    addFavoriteRef(context, favorites, { folderId: featuredFolderId, kind: 'note', targetId: notes.noteFaces })
    addFavoriteRef(context, favorites, { folderId: readingFolderId, kind: 'note', targetId: notes.noteHtml })
    addFavoriteRef(context, favorites, { folderId: readingFolderId, kind: 'note', targetId: notes.notePrimary })
    writeFavoritesDoc(context, repo.id, favorites)

    const trashNoteId = syntheticId(context, 'trash', 1)
    writeTrashNotePackage(context, repo.id, {
      id: trashNoteId,
      title: `待恢复样例（${prefix}）`,
      description: '演示回收站中的可恢复笔记条目。',
      tags: ['展示', '回收站'],
      createdAtMs: now,
      updatedAtMs: now,
      faces: [
        {
          id: 'text',
          kind: 'markdown',
          title: '文本面',
          file: 'text.md',
          content: `# 待恢复样例（${prefix}）\n\n该笔记位于回收站中，可由真实侧车恢复回笔记索引。\n`,
        },
      ],
    })

    const derived = rebuildNoteIndexes(context, repo.id)

    return {
      counts: {
        repos: 1,
        notes: writtenNotes.length,
        markdownFaces: 3,
        mindmapFaces: 1,
        htmlFaces: 1,
        folders: 2,
        folderRefs: 5,
        assets: 1,
        trashNotes: 1,
        refs: refsContribution,
      },
      notes: [
        `展示知识库 ${repo.id} 已写入 ${writtenNotes.length} 篇笔记与 1 张 1×1 PNG 素材`,
        `本批次写入 ${refsContribution} 条引用；全仓库派生索引当前共 ${derived.refs} 条引用`,
        '收藏夹与回收站条目可与既有批次共存',
      ],
    }
  },
}

registerTopic(knowledgeShowcaseTopic)
