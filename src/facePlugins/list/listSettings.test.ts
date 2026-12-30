import { describe, expect, it } from 'vitest'

import { formatFaceSettingValue } from '../settings'
import { DEFAULT_LIST_MAX_VISIBLE_LINES, readListSettings, resolveListLineMaxHeightPx } from './listSettings'

describe('listSettings 列表面内滚动行数上限设置解析', () => {
  it('缺省默认 20 行，非法值回退默认，合法值收敛至 [3, 100] 整数', () => {
    expect(DEFAULT_LIST_MAX_VISIBLE_LINES).toBe(20)
    expect(readListSettings(undefined)).toEqual({ maxVisibleLines: 20 })
    expect(readListSettings({ maxVisibleLines: 'bad' })).toEqual({ maxVisibleLines: 20 })
    expect(readListSettings({ maxVisibleLines: 1 })).toEqual({ maxVisibleLines: 3 })
    expect(readListSettings({ maxVisibleLines: 200 })).toEqual({ maxVisibleLines: 100 })
    expect(readListSettings({ maxVisibleLines: 8.6 })).toEqual({ maxVisibleLines: 9 })
  })

  it('按行数换算一级与二级条目的限高像素，并支持 lines 格式展示文本', () => {
    expect(resolveListLineMaxHeightPx(20, 1)).toBeGreaterThan(resolveListLineMaxHeightPx(5, 1))
    expect(resolveListLineMaxHeightPx(20, 1)).toBeGreaterThan(resolveListLineMaxHeightPx(20, 2))
    expect(
      formatFaceSettingValue(
        {
          key: 'maxVisibleLines',
          kind: 'number',
          label: '条目内滚动行数上限',
          format: 'lines',
          default: 20,
          min: 3,
          max: 100,
          step: 1,
        },
        20,
      ),
    ).toBe('20 行')
  })
})
