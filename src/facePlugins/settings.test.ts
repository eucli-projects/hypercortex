import { describe, expect, it } from 'vitest'

import type { FaceSettingEnumField } from './protocol'
import { normalizeFaceSettingValue, resolveFaceSettingValues } from './settings'

describe('facePlugins settings 枚举扩展前缀校验', () => {
  const themeField: FaceSettingEnumField = {
    key: 'theme',
    kind: 'enum',
    label: '主题',
    default: 'default',
    options: [
      { value: 'default', label: '默认' },
      { value: 'dark', label: '暗色' },
    ],
    allowCustomPrefix: 'custom:',
  }

  it('放行已声明枚举项与符合安全标识符规则的自定义前缀值，拦截畸形值', () => {
    expect(normalizeFaceSettingValue(themeField, 'default')).toBe('default')
    expect(normalizeFaceSettingValue(themeField, 'custom:celadon_01')).toBe('custom:celadon_01')
    expect(normalizeFaceSettingValue(themeField, 'custom:a-b-c')).toBe('custom:a-b-c')

    expect(normalizeFaceSettingValue(themeField, 'custom:')).toBeUndefined()
    expect(normalizeFaceSettingValue(themeField, 'custom:bad space')).toBeUndefined()
    expect(normalizeFaceSettingValue(themeField, 'custom:../escape')).toBeUndefined()
    expect(normalizeFaceSettingValue(themeField, 'unknown-skin')).toBeUndefined()
    expect(normalizeFaceSettingValue(themeField, 123)).toBeUndefined()
  })

  it('未声明 allowCustomPrefix 的枚举设置项仍严格限定在 options 内', () => {
    const strictField: FaceSettingEnumField = {
      key: 'layout',
      kind: 'enum',
      label: '布局',
      default: 'logicalStructure',
      options: [{ value: 'logicalStructure', label: '逻辑结构图' }],
    }
    expect(normalizeFaceSettingValue(strictField, 'custom:any')).toBeUndefined()
    expect(
      resolveFaceSettingValues([themeField, strictField], {
        noteSettings: { theme: 'custom:my-theme', layout: 'custom:evil' },
      }),
    ).toEqual({
      theme: 'custom:my-theme',
      layout: 'logicalStructure',
    })
  })
})
