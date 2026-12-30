import * as React from 'react'

import { DEFAULT_COLOR_PRESET_ID, getColorPreset } from './colorPresets'
import type { HyperCortexColorPreset } from './colorPresetTypes'

const DEFAULT_COLOR_PRESET = getColorPreset(DEFAULT_COLOR_PRESET_ID)

const ColorPresetContext = React.createContext<HyperCortexColorPreset>(DEFAULT_COLOR_PRESET)

/** 向整棵界面树提供当前生效的颜色预设对象，供画布类插件等需要解析真实色值的组件实时消费。 */
export function ColorPresetProvider(props: {
  value: HyperCortexColorPreset
  children?: React.ReactNode
}): React.ReactNode {
  return <ColorPresetContext.Provider value={props.value}>{props.children}</ColorPresetContext.Provider>
}

/** 读取当前生效的 HyperCortex 颜色预设；脱离主壳独立渲染（如预览/单测）时安全回退默认预设。 */
export function useColorPreset(): HyperCortexColorPreset {
  return React.useContext(ColorPresetContext)
}
