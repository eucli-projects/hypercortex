import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import assetFileTypesCatalog from '../backend-go/shared/asset_file_types.json'
import {
  normalizeAllNotesLayout,
  normalizeBoolean,
  normalizeFavoritesSidebarMode,
  normalizeSidebarSortMode,
  normalizeTabsMode,
  normalizeTrashAutoDeleteDays,
  normalizeTrashEnabled,
  sanitizeAppSettingsForSave,
} from './appSettingsModel'
import { pickAssetDisplayName } from './assetDisplayName'
import { ACCEPTED_FILE_EXTENSIONS, extFromMime, kindFromMime, mimeFromExt } from './assetFileTypes'
import { buildAssetMarker, buildAssetMarkerBlock, formatAssetMarkerInsertion } from './assetMarker'
import { monthFolder, type HyperCortexAppSettingsV1 } from './core'
import { isExternalHref } from './externalLinkGuard'
import { extractHtmlFaceRefs } from './facePlugins/html/extractRefs'
import {
  GRAPH_CENTER_STRENGTH_MAX,
  GRAPH_CENTER_STRENGTH_MIN,
  GRAPH_LINK_WIDTH_MAX,
  GRAPH_LINK_WIDTH_MIN,
  GRAPH_NODE_RADIUS_LIMIT_MAX,
  GRAPH_NODE_RADIUS_LIMIT_MIN,
  GRAPH_REPULSION_MAX,
  GRAPH_REPULSION_MIN,
} from './graphSettings'
import { MODAL_CAPABLE_PAGE_IDS } from './pageDisplay'
import { MAX_REPO_CACHE_LIMIT, MIN_REPO_CACHE_LIMIT } from './repoCacheLimit'
import { MAX_SIDEBAR_EXPANDED_WIDTH, MIN_SIDEBAR_EXPANDED_WIDTH } from './sidebarWidth'
import type { FavoriteFolder, FavoriteItemRef, HyperCortexFavoritesDocV1 } from './favorites'
import { isValidFolderPath } from './favoritesGraph'
import {
  createFavoritesNav,
  currentFavoritesFolderId,
  favoritesNavTrail,
  goBackFavoritesNav,
  goForwardFavoritesNav,
  navigateFavoritesNav,
  normalizeFavoritesNav,
  reconcileFavoritesNav,
} from './ui/favoritesNavigator'
import {
  createGlobalNavHistory,
  GLOBAL_NAV_MAX_HISTORY,
  isSameNavTarget,
  navigateGlobalNav,
  reconcileGlobalNavHistory,
  rewriteGlobalNavNoteId,
  stepGlobalNavHistory,
  type GlobalNavAvailability,
  type GlobalNavHistoryState,
  type GlobalNavLocation,
} from './ui/globalNavigation'

// 属性测试统一锁定固定种子与运行次数：默认种子可复现，PROPERTY_SEED 可显式覆盖。
// 这里绝不读取 Date.now() / Math.random()，随机性全部来自 fast-check 的种子化生成器。
const DEFAULT_SEED = 20261210
const NUM_RUNS = 100
const MAX_SEED = 0xffffffff

function resolvePropertySeed(): number {
  if (!Object.prototype.hasOwnProperty.call(process.env, 'PROPERTY_SEED')) return DEFAULT_SEED
  const raw = String(process.env.PROPERTY_SEED ?? '').trim()
  if (!/^(0|[1-9]\d*)$/.test(raw)) {
    throw new Error(`PROPERTY_SEED 必须是 0..${MAX_SEED} 的十进制整数，收到：${JSON.stringify(process.env.PROPERTY_SEED)}`)
  }
  const seed = Number(raw)
  if (!Number.isSafeInteger(seed) || seed > MAX_SEED) {
    throw new Error(`PROPERTY_SEED 超出安全整数范围：${raw}`)
  }
  return seed
}

const PROPERTY_SEED = resolvePropertySeed()
const RUN_OPTIONS = { seed: PROPERTY_SEED, numRuns: NUM_RUNS } as const

const extremeNumber = fc.oneof(
  fc.integer({ min: -2_000_000, max: 2_000_000 }),
  fc.double({ noNaN: false, noDefaultInfinity: false, min: -1e6, max: 1e6 }),
  fc.constantFrom(
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.MAX_SAFE_INTEGER,
    Number.MIN_SAFE_INTEGER,
    Number.MAX_VALUE,
    -Number.MAX_VALUE,
    0,
    -0,
    0.25,
    -0.75,
  ),
)

// 脏设置模拟磁盘 JSON 中的标量、数组与普通记录：记录键只使用安全字面量，
// 避免与对象原型成员重名的键干扰 Number / String 的原始值转换。
const dirtyScalar = fc.oneof(fc.constant(null), fc.boolean(), extremeNumber, fc.string({ unit: 'binary', maxLength: 24 }))
const dirtyValue = fc.oneof(
  dirtyScalar,
  fc.array(dirtyScalar, { maxLength: 3 }),
  fc.dictionary(fc.constantFrom('a', 'b', 'x', 'value', 'kind', 'label', 'note', 'ext'), dirtyScalar, {
    maxKeys: 3,
    noNullPrototype: true,
  }),
)

const dirtySettings = fc.record(
  {
    allNotesLayout: dirtyValue,
    tabsCollapsed: dirtyValue,
    tabsMode: dirtyValue,
    tabsSidebarWidth: dirtyValue,
    favoritesSidebarCollapsed: dirtyValue,
    favoritesSidebarMode: dirtyValue,
    favoritesSidebarWidth: dirtyValue,
    sidebarSortMode: dirtyValue,
    shortcuts: dirtyValue,
    shortcutHintsEnabled: dirtyValue,
    facePluginSettings: dirtyValue,
    faceKindOrder: dirtyValue,
    defaultFaceKinds: dirtyValue,
    colorPresetId: dirtyValue,
    pageDisplayModes: dirtyValue,
    graphSettings: dirtyValue,
    trashEnabled: dirtyValue,
    trashAutoDeleteDays: dirtyValue,
    activeRepoId: dirtyValue,
    repoCacheLimit: dirtyValue,
  },
  { requiredKeys: [] },
)

function assertNormalizedSettings(settings: HyperCortexAppSettingsV1): void {
  expect(settings.version).toBe(1)
  for (const [key, value] of Object.entries(settings.shortcuts ?? {})) {
    if (key !== 'version') expect(typeof value).toBe('string')
  }
  expect(typeof settings.shortcutHintsEnabled).toBe('boolean')
  expect(typeof settings.favoritesSidebarCollapsed).toBe('boolean')
  expect(['manual', 'hover']).toContain(settings.favoritesSidebarMode)
  for (const width of [settings.tabsSidebarWidth, settings.favoritesSidebarWidth]) {
    expect(Number.isInteger(width)).toBe(true)
    expect(width).toBeGreaterThanOrEqual(MIN_SIDEBAR_EXPANDED_WIDTH)
    expect(width).toBeLessThanOrEqual(MAX_SIDEBAR_EXPANDED_WIDTH)
  }
  expect(typeof settings.trashEnabled).toBe('boolean')
  expect(Number.isInteger(settings.trashAutoDeleteDays)).toBe(true)
  expect(settings.trashAutoDeleteDays).toBeGreaterThanOrEqual(0)
  expect(settings.trashAutoDeleteDays).toBeLessThanOrEqual(3650)
  expect(settings.repoCacheLimit).toBeGreaterThanOrEqual(MIN_REPO_CACHE_LIMIT)
  expect(settings.repoCacheLimit).toBeLessThanOrEqual(MAX_REPO_CACHE_LIMIT)
  expect(Number.isInteger(settings.repoCacheLimit)).toBe(true)

  const faceSettings = settings.facePluginSettings
  expect(faceSettings).toBeTruthy()
  expect(Array.isArray(faceSettings)).toBe(false)
  for (const value of Object.values(faceSettings ?? {})) {
    expect(value).toBeTruthy()
    expect(typeof value).toBe('object')
    expect(Array.isArray(value)).toBe(false)
  }

  for (const pageId of MODAL_CAPABLE_PAGE_IDS) {
    expect(['page', 'modal']).toContain(settings.pageDisplayModes?.[pageId])
  }

  const graph = settings.graphSettings
  expect(graph).toBeTruthy()
  expect(graph?.repulsion).toBeGreaterThanOrEqual(GRAPH_REPULSION_MIN)
  expect(graph?.repulsion).toBeLessThanOrEqual(GRAPH_REPULSION_MAX)
  expect(graph?.centerStrength).toBeGreaterThanOrEqual(GRAPH_CENTER_STRENGTH_MIN)
  expect(graph?.centerStrength).toBeLessThanOrEqual(GRAPH_CENTER_STRENGTH_MAX)
  expect(graph?.minNodeRadius).toBeGreaterThanOrEqual(GRAPH_NODE_RADIUS_LIMIT_MIN)
  expect(graph?.minNodeRadius).toBeLessThanOrEqual(GRAPH_NODE_RADIUS_LIMIT_MAX)
  expect(graph?.maxNodeRadius).toBeGreaterThanOrEqual(graph?.minNodeRadius ?? Number.NaN)
  expect(graph?.maxNodeRadius).toBeLessThanOrEqual(GRAPH_NODE_RADIUS_LIMIT_MAX)
  expect(graph?.linkWidth).toBeGreaterThanOrEqual(GRAPH_LINK_WIDTH_MIN)
  expect(graph?.linkWidth).toBeLessThanOrEqual(GRAPH_LINK_WIDTH_MAX)
  expect(typeof graph?.showArrows).toBe('boolean')
  expect(typeof graph?.dimOnHover).toBe('boolean')
}

describe('应用设置归一化不变量', () => {
  it('枚举与布尔归一化闭合于合法取值，且再次归一化不变', () => {
    fc.assert(
      fc.property(fc.anything(), value => {
        const layout = normalizeAllNotesLayout(value)
        expect(['list', 'grid', 'icon']).toContain(layout)
        expect(normalizeAllNotesLayout(layout)).toBe(layout)

        const bool = normalizeBoolean(value)
        expect(typeof bool).toBe('boolean')
        expect(normalizeBoolean(bool)).toBe(bool)

        const tabsMode = normalizeTabsMode(value)
        expect(['manual', 'hover']).toContain(tabsMode)
        expect(normalizeTabsMode(tabsMode)).toBe(tabsMode)

        const favoritesMode = normalizeFavoritesSidebarMode(value)
        expect(['manual', 'hover']).toContain(favoritesMode)
        expect(normalizeFavoritesSidebarMode(favoritesMode)).toBe(favoritesMode)

        const sortMode = normalizeSidebarSortMode(value)
        expect(['precision', 'sortable']).toContain(sortMode)
        expect(normalizeSidebarSortMode(sortMode)).toBe(sortMode)

        const trashEnabled = normalizeTrashEnabled(value)
        expect(typeof trashEnabled).toBe('boolean')
        expect(normalizeTrashEnabled(trashEnabled)).toBe(trashEnabled)
      }),
      RUN_OPTIONS,
    )
  })

  it('垃圾天数归一化闭合于 0..3650 的整数，且再次归一化不变', () => {
    fc.assert(
      fc.property(dirtyValue, value => {
        const days = normalizeTrashAutoDeleteDays(value)
        expect(Number.isInteger(days)).toBe(true)
        expect(days).toBeGreaterThanOrEqual(0)
        expect(days).toBeLessThanOrEqual(3650)
        expect(normalizeTrashAutoDeleteDays(days)).toBe(days)
      }),
      RUN_OPTIONS,
    )
  })

  it('落库收敛：归一化字段闭合、版本归 1，且整体再次收敛不变', () => {
    fc.assert(
      fc.property(dirtySettings, dirty => {
        const first = sanitizeAppSettingsForSave(dirty as unknown as HyperCortexAppSettingsV1)
        assertNormalizedSettings(first)
        const second = sanitizeAppSettingsForSave(first)
        expect(second).toEqual(first)
      }),
      RUN_OPTIONS,
    )
  })
})

describe('资产文件类型与展示名不变量', () => {
  it('任意文本输入永不抛错，类别始终闭合于四种资产类别', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 64 }), text => {
        expect(typeof extFromMime(text)).toBe('string')
        expect(typeof mimeFromExt(text)).toBe('string')
        expect(['image', 'audio', 'video', 'document']).toContain(kindFromMime(text))
      }),
      RUN_OPTIONS,
    )
  })

  it('目录内扩展名与规范 MIME 的往返映射稳定，且大小写、点前缀与 MIME 参数不改变结果', () => {
    const catalogExt = fc.constantFrom(...ACCEPTED_FILE_EXTENSIONS)
    fc.assert(
      fc.property(catalogExt, ext => {
        const canonicalMime = mimeFromExt(ext)
        expect(canonicalMime).not.toBe('')
        const representative = extFromMime(canonicalMime)
        expect(ACCEPTED_FILE_EXTENSIONS).toContain(representative)
        expect(mimeFromExt(representative)).toBe(canonicalMime)

        expect(mimeFromExt(`.${ext.toUpperCase()}`)).toBe(canonicalMime)
        expect(mimeFromExt(`  ${ext}  `)).toBe(canonicalMime)
        expect(extFromMime(` ${canonicalMime.toUpperCase()}; charset=utf-8 `)).toBe(representative)
      }),
      RUN_OPTIONS,
    )
  })

  it('共享目录中每个扩展名、MIME 与别名都和类型表一致', () => {
    type CatalogEntry = { ext: string; mime: string; kind: string; mimeAliases?: string[] }
    const catalog = assetFileTypesCatalog as CatalogEntry[]
    const firstExtByMime = new Map<string, string>()
    for (const entry of catalog) {
      if (!firstExtByMime.has(entry.mime)) firstExtByMime.set(entry.mime, entry.ext)
    }
    fc.assert(
      fc.property(fc.constantFrom(...catalog), entry => {
        expect(mimeFromExt(entry.ext)).toBe(entry.mime)
        expect(extFromMime(entry.mime)).toBe(firstExtByMime.get(entry.mime))
        expect(kindFromMime(entry.mime)).toBe(entry.kind)
        for (const alias of entry.mimeAliases ?? []) {
          expect(ACCEPTED_FILE_EXTENSIONS).toContain(extFromMime(alias))
          expect(kindFromMime(alias)).toBe(entry.kind)
        }
      }),
      RUN_OPTIONS,
    )
  })

  it('展示名任意脏输入永不抛错，且始终产出非空名称并遵守优先级', () => {
    const displayNameInput = fc.record(
      {
        explicitName: dirtyValue,
        indexName: dirtyValue,
        sourceName: dirtyValue,
        ext: dirtyValue,
      },
      { requiredKeys: [] },
    )
    fc.assert(
      fc.property(displayNameInput, input => {
        const name = pickAssetDisplayName(input)
        expect(typeof name).toBe('string')
        expect(name.length).toBeGreaterThan(0)

        const explicit = String(input.explicitName || '').trim()
        const indexName = String(input.indexName || '').trim()
        const sourceName = String(input.sourceName || '').trim()
        const ext = String(input.ext || '')
          .toLowerCase()
          .replace(/^\./, '')
          .trim()
        if (explicit) expect(name).toBe(explicit)
        else if (indexName) expect(name).toBe(indexName)
        else if (sourceName) expect(name).toBe(sourceName)
        else if (ext) expect(name).toBe(`.${ext}`)
        else expect(name).toBe('文件')
      }),
      RUN_OPTIONS,
    )
  })
})

describe('资产引用标记不变量', () => {
  const safeAssetId = fc.stringMatching(/^[A-Za-z0-9_-]{1,16}$/)
  const safeExt = fc.constantFrom('', 'png', 'PNG', ' mp4 ', '.jpg', 'tar.gz')
  const safeKind = fc.constantFrom('image', 'video', 'audio', 'document')

  it('标记始终以 asset 协议包裹、包含资产标识，并按类别补齐默认宽度', () => {
    fc.assert(
      fc.property(safeAssetId, safeExt, safeKind, (assetId, ext, kind) => {
        const marker = buildAssetMarker({ assetId, ext, kind })
        const normalizedExt = ext.trim().toLowerCase()
        const ref = normalizedExt ? `${assetId}.${normalizedExt}` : assetId
        expect(marker.startsWith('{{asset:')).toBe(true)
        expect(marker.endsWith('}}')).toBe(true)
        expect(marker).toContain(assetId)
        expect(marker).toContain(ref)
        if (kind === 'image') expect(marker).toBe(`{{asset:${ref}||320}}`)
        else if (kind === 'video') expect(marker).toBe(`{{asset:${ref}||480}}`)
        else expect(marker).toBe(`{{asset:${ref}}}`)
      }),
      RUN_OPTIONS,
    )
  })

  it('任意文本资产标识与扩展名永不抛错，且大写与首尾空白不改变标记', () => {
    fc.assert(
      fc.property(
        fc.string({ unit: 'binary', minLength: 1, maxLength: 16 }),
        fc.stringMatching(/^[A-Za-z0-9]{0,8}$/),
        safeKind,
        (assetId, ext, kind) => {
          const marker = buildAssetMarker({ assetId, ext, kind } as never)
          expect(marker.startsWith('{{asset:')).toBe(true)
          expect(marker.endsWith('}}')).toBe(true)
          expect(marker).toContain(assetId.trim())
          expect(buildAssetMarker({ assetId, ext: `  ${ext.toUpperCase()}  `, kind } as never)).toBe(marker)
        },
      ),
      RUN_OPTIONS,
    )
  })

  it('标记块逐行连接且行数与资产数一致，空数组产出空块', () => {
    const markerAsset = fc.record({ assetId: safeAssetId, ext: safeExt, kind: safeKind })
    fc.assert(
      fc.property(fc.array(markerAsset, { maxLength: 8 }), assets => {
        const block = buildAssetMarkerBlock(assets)
        const markers = assets.map(buildAssetMarker)
        expect(block).toBe(markers.join('\n'))
        if (markers.length === 0) {
          expect(block).toBe('')
        } else {
          expect(block.split('\n')).toHaveLength(markers.length)
          for (const marker of markers) expect(block).toContain(marker)
        }
      }),
      RUN_OPTIONS,
    )
  })

  it('插入格式化只按前后文空白状态补行分隔，空块不产生插入', () => {
    fc.assert(
      fc.property(
        fc.string({ unit: 'binary', maxLength: 24 }),
        fc.string({ unit: 'binary', maxLength: 24 }),
        fc.string({ unit: 'binary', minLength: 1, maxLength: 24 }),
        (before, after, markerBlock) => {
          const result = formatAssetMarkerInsertion(markerBlock, before, after)
          const prefix = before.length > 0 && !/\s$/.test(before) ? '\n' : ''
          const suffix = after.length > 0 && !/^\s/.test(after) ? '\n' : ''
          expect(result).toBe(`${prefix}${markerBlock}${suffix}`)
          expect(result).toContain(markerBlock)
        },
      ),
      RUN_OPTIONS,
    )
    for (const emptyBlock of ['', null, undefined]) {
      expect(formatAssetMarkerInsertion(emptyBlock as string, '前文', '后文')).toBe('')
    }
  })
})

describe('外部链接守卫不变量', () => {
  const INTERNAL_BASE = 'https://notes.example.test/app/index.html'
  const sameOriginPath = fc
    .array(fc.stringMatching(/^[A-Za-z0-9._~-]{0,10}$/), { maxLength: 4 })
    .map(parts => `/${parts.filter(Boolean).join('/')}`)

  it('锚点、about:blank、内部协议与同源地址稳定判定为非外链', () => {
    const internalHref = fc.oneof(
      fc.string({ unit: 'binary', maxLength: 32 }).map(fragment => `#${fragment}`),
      fc.constant('about:blank'),
      sameOriginPath,
      sameOriginPath.map(path => `https://notes.example.test${path}`),
      sameOriginPath.map(path => `tauri://localhost${path}`),
    )
    fc.assert(
      fc.property(internalHref, href => {
        expect(isExternalHref(href, INTERNAL_BASE)).toBe(false)
      }),
      RUN_OPTIONS,
    )
  })

  it('跨源 http/https 与 mailto 稳定判定为外链', () => {
    const externalHost = fc.domain().filter(host => host.toLowerCase() !== 'notes.example.test')
    fc.assert(
      fc.property(externalHost, host => {
        expect(isExternalHref(`https://${host}/note`, INTERNAL_BASE)).toBe(true)
        expect(isExternalHref(`http://${host}/note`, INTERNAL_BASE)).toBe(true)
      }),
      RUN_OPTIONS,
    )
    fc.assert(
      fc.property(fc.emailAddress(), email => {
        expect(isExternalHref(`mailto:${email}`, INTERNAL_BASE)).toBe(true)
      }),
      RUN_OPTIONS,
    )
  })

  it('畸形链接与畸形基准地址永不抛异常，结果始终是布尔值', () => {
    fc.assert(
      fc.property(
        fc.string({ unit: 'binary', maxLength: 64 }),
        fc.string({ unit: 'binary', maxLength: 64 }),
        (href, baseHref) => {
          expect(typeof isExternalHref(href, baseHref)).toBe('boolean')
        },
      ),
      RUN_OPTIONS,
    )
  })
})

describe('HTML 面引用提取与月份目录不变量', () => {
  const safeId = fc.stringMatching(/^[A-Za-z0-9_-]{1,16}$/)
  const maskWrapper = fc.constantFrom(
    (id: string) => `<script>[[note_id=${id}]]</script>`,
    (id: string) => `<style>[[note_id=${id}]]</style>`,
    (id: string) => `<pre>[[note_id=${id}]]</pre>`,
    (id: string) => `<code>[[note_id=${id}]]</code>`,
    (id: string) => `<!--[[note_id=${id}]]-->`,
  )

  it('任意 HTML 文本提取引用永不抛错，结果按笔记与面去重且标识合法', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 256 }), html => {
        const refs = extractHtmlFaceRefs(html)
        expect(Array.isArray(refs)).toBe(true)
        const keys = new Set<string>()
        for (const ref of refs) {
          expect(ref.noteId.length).toBeGreaterThan(0)
          expect(ref.noteId.trim()).toBe(ref.noteId)
          if (ref.faceId !== undefined) {
            expect(ref.faceId.length).toBeGreaterThan(0)
            expect(ref.faceId.trim()).toBe(ref.faceId)
          }
          const key = `${ref.noteId}\u0000${ref.faceId ?? ''}`
          expect(keys.has(key)).toBe(false)
          keys.add(key)
        }
      }),
      RUN_OPTIONS,
    )
  })

  it('普通文本中的合法占位符稳定提取', () => {
    fc.assert(
      fc.property(safeId, fc.option(safeId, { nil: undefined }), fc.string({ unit: 'binary', maxLength: 32 }), (noteId, faceId, rawPrefix) => {
        const prefix = rawPrefix.replaceAll('<', ' ').replaceAll('>', ' ')
        const body = `<p>${prefix}</p>[[note_id=${noteId}${faceId ? `|face=${faceId}` : ''}]]`
        const refs = extractHtmlFaceRefs(body)
        expect(refs).toContainEqual(faceId ? { noteId, faceId } : { noteId })
      }),
      RUN_OPTIONS,
    )
  })

  it('代码与注释区域内的占位符被遮蔽，区域外的占位符仍可提取', () => {
    fc.assert(
      fc.property(safeId, maskWrapper, (hiddenId, wrap) => {
        const visibleId = `${hiddenId}_visible`
        const body = `${wrap(hiddenId)}<p>[[note_id=${visibleId}]]</p>`
        const noteIds = extractHtmlFaceRefs(body).map(ref => ref.noteId)
        expect(noteIds).not.toContain(hiddenId)
        expect(noteIds).toContain(visibleId)
      }),
      RUN_OPTIONS,
    )
  })

  it('重复占位符只保留一条引用', () => {
    fc.assert(
      fc.property(safeId, safeId, fc.array(fc.constantFrom('', ' ', 'x'), { maxLength: 6 }), (noteId, faceId, gaps) => {
        const placeholder = `[[note_id=${noteId}|face=${faceId}]]`
        const body = gaps.join(placeholder) + placeholder
        const matching = extractHtmlFaceRefs(body).filter(ref => ref.noteId === noteId && ref.faceId === faceId)
        expect(matching).toHaveLength(1)
      }),
      RUN_OPTIONS,
    )
  })

  it('monthFolder 始终输出 YYYY-MM，且只由入参日期决定', () => {
    fc.assert(
      fc.property(
        fc.date({ noInvalidDate: true, min: new Date('2000-01-01T00:00:00.000Z'), max: new Date('2099-12-31T23:59:59.999Z') }),
        date => {
          const value = monthFolder(date)
          expect(value).toMatch(/^\d{4}-(0[1-9]|1[0-2])$/)
          expect(value).toBe(monthFolder(new Date(date.getTime())))
          const [year, month] = value.split('-')
          expect(Number(year)).toBe(date.getFullYear())
          expect(Number(month)).toBe(date.getMonth() + 1)
        },
      ),
      RUN_OPTIONS,
    )
  })
})

describe('全局导航历史状态机不变量', () => {
  const nonDetailPageArb = fc.constantFrom<'home' | 'index' | 'attachments' | 'all-notes' | 'graph' | 'settings' | 'trash'>(
    'home',
    'index',
    'attachments',
    'all-notes',
    'graph',
    'settings',
    'trash',
  )
  const noteIdArb = fc.constantFrom('n1', 'n2', 'n3', 'draft_1')
  const assetKeyArb = fc.constantFrom('a1.png', 'a2.pdf')
  const folderIdArb = fc.constantFrom('root', 'f1', 'f2')

  const navLocationArb: fc.Arbitrary<GlobalNavLocation> = fc.oneof(
    nonDetailPageArb.map(page => ({ page })),
    fc.record({
      page: fc.constant<'note-detail'>('note-detail'),
      tabKey: noteIdArb.map(id => `note:${id}`),
      selectionSource: fc.constant<'tabs'>('tabs'),
    }),
    fc.record({
      page: fc.constant<'note-detail'>('note-detail'),
      tabKey: noteIdArb.map(id => `note:${id}`),
      selectionSource: fc.constant<'favorites'>('favorites'),
      favoritesFolderId: folderIdArb,
    }),
    fc.record({
      page: fc.constant<'asset-detail'>('asset-detail'),
      tabKey: assetKeyArb.map(key => `asset:${key}`),
      selectionSource: fc.constant<'tabs'>('tabs'),
    }),
    fc.record({
      page: fc.constant<'asset-detail'>('asset-detail'),
      tabKey: assetKeyArb.map(key => `asset:${key}`),
      selectionSource: fc.constant<'favorites'>('favorites'),
      favoritesFolderId: folderIdArb,
    }),
  )

  type NavOp =
    | { kind: 'navigate'; loc: GlobalNavLocation; recordHistory: boolean }
    | { kind: 'back' }
    | { kind: 'forward' }
    | { kind: 'toggleNote'; id: string }
    | { kind: 'toggleAsset'; key: string }
    | { kind: 'toggleOpenTab'; key: string }
    | { kind: 'toggleFolder'; id: string }
    | { kind: 'toggleModal'; page: 'index' | 'attachments' | 'all-notes' | 'settings' }
    | { kind: 'promoteDraft' }

  const navOpArb: fc.Arbitrary<NavOp> = fc.oneof(
    fc.record({ kind: fc.constant<'navigate'>('navigate'), loc: navLocationArb, recordHistory: fc.boolean() }),
    fc.constant<NavOp>({ kind: 'back' }),
    fc.constant<NavOp>({ kind: 'forward' }),
    fc.record({ kind: fc.constant<'toggleNote'>('toggleNote'), id: noteIdArb }),
    fc.record({ kind: fc.constant<'toggleAsset'>('toggleAsset'), key: assetKeyArb }),
    fc.record({
      kind: fc.constant<'toggleOpenTab'>('toggleOpenTab'),
      key: fc.oneof(noteIdArb.map(id => `note:${id}`), assetKeyArb.map(key => `asset:${key}`)),
    }),
    fc.record({ kind: fc.constant<'toggleFolder'>('toggleFolder'), id: fc.constantFrom('f1', 'f2') }),
    fc.record({
      kind: fc.constant<'toggleModal'>('toggleModal'),
      page: fc.constantFrom<'index' | 'attachments' | 'all-notes' | 'settings'>('index', 'attachments', 'all-notes', 'settings'),
    }),
    fc.constant<NavOp>({ kind: 'promoteDraft' }),
  )

  function assertReconciledInvariants(state: GlobalNavHistoryState, availability: GlobalNavAvailability): void {
    const reconciled = reconcileGlobalNavHistory(state, availability)
    // 调和幂等且返回原引用。
    expect(reconcileGlobalNavHistory(reconciled, availability)).toBe(reconciled)

    // 长度边界。
    expect(reconciled.back.length).toBeLessThanOrEqual(GLOBAL_NAV_MAX_HISTORY)
    expect(reconciled.forward.length).toBeLessThanOrEqual(GLOBAL_NAV_MAX_HISTORY)

    // 栈内无相邻重复目标，且栈顶与 current 目标不同。
    for (const stack of [reconciled.back, reconciled.forward]) {
      for (let i = 1; i < stack.length; i += 1) {
        expect(isSameNavTarget(stack[i - 1], stack[i])).toBe(false)
      }
      if (stack.length > 0) {
        expect(isSameNavTarget(stack[stack.length - 1], reconciled.current)).toBe(false)
      }
    }

    // 核心等价不变量：按钮可用态 (length > 0) 与实际可回溯性 (step.target !== null) 100% 严格等价。
    const backProbe = stepGlobalNavHistory(reconciled, 'back', availability)
    expect(backProbe.target !== null).toBe(reconciled.back.length > 0)
    const forwardProbe = stepGlobalNavHistory(reconciled, 'forward', availability)
    expect(forwardProbe.target !== null).toBe(reconciled.forward.length > 0)
  }

  it('任意导航、实体增删、标签开关、模态切换与草稿转正序列下，历史不变量与按钮一致性恒成立', () => {
    fc.assert(
      fc.property(fc.array(navOpArb, { maxLength: 60 }), ops => {
        const notes = new Set<string>(['n1', 'n2', 'n3', 'draft_1', 'n_promoted'])
        const assets = new Set<string>(['a1.png', 'a2.pdf'])
        const openTabs = new Set<string>(['note:n1', 'note:n2', 'asset:a1.png'])
        const folders = new Set<string>(['root', 'f1', 'f2'])
        const modals = new Set<string>()
        let draftPromoted = false

        const makeAvailability = (): GlobalNavAvailability => ({
          isPageModal: page => modals.has(page),
          resolveNoteId: id => (draftPromoted && id === 'draft_1' ? 'n_promoted' : id),
          notesReady: true,
          hasNote: id => notes.has(id),
          assetsReady: true,
          hasAsset: key => assets.has(key),
          openTabKeys: openTabs,
          favoritesReady: true,
          hasFavoritesFolder: id => id === 'root' || folders.has(id),
        })

        let state = createGlobalNavHistory({ page: 'home' })
        for (const op of ops) {
          const availability = makeAvailability()
          switch (op.kind) {
            case 'navigate':
              state = navigateGlobalNav(reconcileGlobalNavHistory(state, availability), op.loc, {
                recordHistory: op.recordHistory,
              })
              break
            case 'back':
              state = stepGlobalNavHistory(state, 'back', availability).state
              break
            case 'forward':
              state = stepGlobalNavHistory(state, 'forward', availability).state
              break
            case 'toggleNote':
              if (notes.has(op.id)) notes.delete(op.id)
              else notes.add(op.id)
              break
            case 'toggleAsset':
              if (assets.has(op.key)) assets.delete(op.key)
              else assets.add(op.key)
              break
            case 'toggleOpenTab':
              if (openTabs.has(op.key)) openTabs.delete(op.key)
              else openTabs.add(op.key)
              break
            case 'toggleFolder':
              if (folders.has(op.id)) folders.delete(op.id)
              else folders.add(op.id)
              break
            case 'toggleModal':
              if (modals.has(op.page)) modals.delete(op.page)
              else modals.add(op.page)
              break
            case 'promoteDraft':
              if (!draftPromoted) {
                draftPromoted = true
                notes.delete('draft_1')
                notes.add('n_promoted')
                if (openTabs.delete('note:draft_1')) openTabs.add('note:n_promoted')
                state = rewriteGlobalNavNoteId(state, 'draft_1', 'n_promoted')
              }
              break
          }
          assertReconciledInvariants(state, makeAvailability())
        }
      }),
      RUN_OPTIONS,
    )
  })
})

describe('收藏夹导航面包屑与浏览历史不变量', () => {
  const NODE_IDS = ['root', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6'] as const

  // 构造任意合法无环 DAG（只允许低序号节点指向高序号节点，天然无环，允许单父、多父与孤立节点）。
  const arbitraryFavoritesDag = fc
    .array(
      fc.tuple(
        fc.integer({ min: 0, max: NODE_IDS.length - 2 }),
        fc.integer({ min: 1, max: NODE_IDS.length - 1 }),
      ),
      { maxLength: 14 },
    )
    .map((pairs): HyperCortexFavoritesDocV1 => {
      const folders: Record<string, FavoriteFolder> = {}
      const refsByFolderId: Record<string, FavoriteItemRef[]> = {}
      for (const id of NODE_IDS) {
        folders[id] = { id, title: id === 'root' ? '' : id, description: '', createdAtMs: 1, updatedAtMs: 1 }
        refsByFolderId[id] = []
      }
      const seen = new Set<string>()
      let refSeq = 0
      for (const [fromIdx, toIdx] of pairs) {
        if (fromIdx >= toIdx) continue
        const fromId = NODE_IDS[fromIdx]
        const toId = NODE_IDS[toIdx]
        const key = `${fromId}->${toId}`
        if (seen.has(key)) continue
        seen.add(key)
        refsByFolderId[fromId].push({
          id: `r${refSeq++}`,
          folderId: fromId,
          kind: 'folder',
          targetId: toId,
          layout: { x: 0, y: 0, w: 2, h: 2 },
          createdAtMs: 1,
          updatedAtMs: 1,
        })
      }
      return { version: 1, rootFolderId: 'root', folders, refsByFolderId }
    })

  type NavStep =
    | { kind: 'navigate'; targetId: string }
    | { kind: 'back' }
    | { kind: 'forward' }
    | { kind: 'reconcile' }

  const arbitraryNavStep: fc.Arbitrary<NavStep> = fc.oneof(
    fc.constantFrom(...NODE_IDS).map(targetId => ({ kind: 'navigate' as const, targetId })),
    fc.constant({ kind: 'back' as const }),
    fc.constant({ kind: 'forward' as const }),
    fc.constant({ kind: 'reconcile' as const }),
  )

  it('任意随机导航与前进/后退序列下，顶部路径面包屑始终无重复、根锚定且每条边均真实存在，且不丢历史', () => {
    fc.assert(
      fc.property(arbitraryFavoritesDag, fc.array(arbitraryNavStep, { maxLength: 40 }), (doc, steps) => {
        let state = createFavoritesNav()
        for (const step of steps) {
          if (step.kind === 'navigate') state = navigateFavoritesNav(state, step.targetId, doc)
          else if (step.kind === 'back') state = goBackFavoritesNav(state, doc)
          else if (step.kind === 'forward') state = goForwardFavoritesNav(state, doc)
          else state = reconcileFavoritesNav(state, doc)

          const trail = favoritesNavTrail(state, doc)
          expect(trail[0]).toBe('root')
          expect(trail[trail.length - 1]).toBe(currentFavoritesFolderId(state))
          // 绝无重复节点（杜绝重复根目录或反复叠加历史）
          expect(new Set(trail).size).toBe(trail.length)
          // 路径在文档中真实合法（孤立节点允许首段脱离根）
          expect(
            isValidFolderPath(doc, trail) || isValidFolderPath(doc, trail, { allowOrphanHead: true }),
          ).toBe(true)
          // 持久化归一完全幂等
          const normalized = normalizeFavoritesNav(state)
          expect(normalizeFavoritesNav(normalized)).toEqual(normalized)
        }
      }),
      RUN_OPTIONS,
    )
  })

  it('normalizeFavoritesNav 对任意脏数据永不抛错且严格幂等', () => {
    fc.assert(
      fc.property(fc.anything(), dirty => {
        const first = normalizeFavoritesNav(dirty)
        expect(first.currentPath[0]).toBe('root')
        expect(new Set(first.currentPath).size).toBe(first.currentPath.length)
        expect(first.back.length).toBeLessThanOrEqual(128)
        expect(first.forward.length).toBeLessThanOrEqual(128)
        expect(normalizeFavoritesNav(first)).toEqual(first)
      }),
      RUN_OPTIONS,
    )
  })
})
