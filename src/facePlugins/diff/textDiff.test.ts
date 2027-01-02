import { describe, expect, it } from 'vitest'

import { computeUnifiedTextDiff } from './textDiff'

describe('computeUnifiedTextDiff 纯函数统一差异引擎', () => {
  it('空文本对比返回零行与无变更', () => {
    const result = computeUnifiedTextDiff('', '')
    expect(result).toEqual({
      lines: [],
      addedCount: 0,
      removedCount: 0,
      hasChanges: false,
    })
  })

  it('首个历史版本（空基线对比）全部标记为新增并带连续新行号', () => {
    const result = computeUnifiedTextDiff('', '# 标题\n\n第一行正文')
    expect(result.hasChanges).toBe(true)
    expect(result.addedCount).toBe(3)
    expect(result.removedCount).toBe(0)
    expect(result.lines.map(line => [line.kind, line.oldLineNumber, line.newLineNumber])).toEqual([
      ['added', null, 1],
      ['added', null, 2],
      ['added', null, 3],
    ])
  })

  it('完全相同的两版源码返回无变更上下文并规范化 CRLF 与末尾换行符', () => {
    const result = computeUnifiedTextDiff('第一行\r\n第二行\r\n', '第一行\n第二行\n')
    expect(result.hasChanges).toBe(false)
    expect(result.addedCount).toBe(0)
    expect(result.removedCount).toBe(0)
    expect(result.lines.map(line => [line.kind, line.oldLineNumber, line.newLineNumber])).toEqual([
      ['context', 1, 1],
      ['context', 2, 2],
    ])
  })

  it('混合增删改保留精准双行号并对中文与代码变更生成行内字词级高亮', () => {
    const before = [
      '# 文本面与思维导图面',
      '用于验收多面文档的读取与搜索。',
      'const mode = "preview"',
      '保持不变的尾行',
    ].join('\n')
    const after = [
      '# 文本面与思维导图面',
      '用于验收多面文档的编辑与检索。',
      'const mode = "diff"',
      '新增的一行补充',
      '保持不变的尾行',
    ].join('\n')

    const result = computeUnifiedTextDiff(before, after)
    expect(result.hasChanges).toBe(true)
    expect(result.removedCount).toBe(2)
    expect(result.addedCount).toBe(3)

    const removedCjk = result.lines.find(line => line.kind === 'removed' && line.oldLineNumber === 2)
    const addedCjk = result.lines.find(line => line.kind === 'added' && line.newLineNumber === 2)
    expect(removedCjk?.segments.some(seg => !seg.changed && seg.text.includes('用于验收多面文档的'))).toBe(true)
    expect(removedCjk?.segments.filter(seg => seg.changed).map(seg => seg.text).join('')).toContain('读')
    expect(addedCjk?.segments.filter(seg => seg.changed).map(seg => seg.text).join('')).toContain('编')

    const removedCode = result.lines.find(line => line.kind === 'removed' && line.oldLineNumber === 3)
    const addedCode = result.lines.find(line => line.kind === 'added' && line.newLineNumber === 3)
    expect(removedCode?.segments.some(seg => seg.changed && seg.text === 'preview')).toBe(true)
    expect(addedCode?.segments.some(seg => seg.changed && seg.text === 'diff')).toBe(true)

    const tail = result.lines[result.lines.length - 1]
    expect(tail).toMatchObject({ kind: 'context', oldLineNumber: 4, newLineNumber: 5 })
  })

  it('整篇删除场景返回完整旧行号与零新增', () => {
    const result = computeUnifiedTextDiff('甲\n乙', '')
    expect(result.hasChanges).toBe(true)
    expect(result.removedCount).toBe(2)
    expect(result.addedCount).toBe(0)
    expect(result.lines.map(line => [line.kind, line.oldLineNumber, line.newLineNumber])).toEqual([
      ['removed', 1, null],
      ['removed', 2, null],
    ])
  })

  it('超大文档单点改动经前后缀裁剪后仍能瞬时精准定位变更', () => {
    const prefix = Array.from({ length: 1500 }, (_, i) => `line-${i}`)
    const before = [...prefix, 'old-target', 'tail-end'].join('\n')
    const after = [...prefix, 'new-target', 'tail-end'].join('\n')
    const result = computeUnifiedTextDiff(before, after)
    expect(result.removedCount).toBe(1)
    expect(result.addedCount).toBe(1)
    expect(result.lines.filter(line => line.kind === 'removed')[0]?.oldLineNumber).toBe(1501)
    expect(result.lines.filter(line => line.kind === 'added')[0]?.newLineNumber).toBe(1501)
  })
})
