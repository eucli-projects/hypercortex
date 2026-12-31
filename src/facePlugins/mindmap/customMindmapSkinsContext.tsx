import * as React from 'react'

import { compileCustomMindmapSkin, type CustomMindmapSkinRecordV1 } from './mindmapSkinImport'
import type { MindmapSkinDefinition } from './mindmapSkins'

export type CustomMindmapSkinsContextValue = {
  records: readonly CustomMindmapSkinRecordV1[]
  customSkins: readonly MindmapSkinDefinition[]
  upsertSkin: (record: CustomMindmapSkinRecordV1) => void
  deleteSkin: (id: string) => void
}

const EMPTY_VALUE: CustomMindmapSkinsContextValue = {
  records: [],
  customSkins: [],
  upsertSkin: () => {},
  deleteSkin: () => {},
}

const CustomMindmapSkinsContext = React.createContext<CustomMindmapSkinsContextValue>(EMPTY_VALUE)

/** 向整棵界面树提供用户全局导入的自定义思维导图皮肤集合与增删动作。 */
export function CustomMindmapSkinsProvider(props: {
  value: {
    records: readonly CustomMindmapSkinRecordV1[]
    upsertSkin: (record: CustomMindmapSkinRecordV1) => void
    deleteSkin: (id: string) => void
  }
  children?: React.ReactNode
}): React.ReactNode {
  const { records, upsertSkin, deleteSkin } = props.value
  const compiled = React.useMemo(() => records.map(compileCustomMindmapSkin), [records])
  const contextValue = React.useMemo<CustomMindmapSkinsContextValue>(
    () => ({ records, customSkins: compiled, upsertSkin, deleteSkin }),
    [compiled, deleteSkin, records, upsertSkin],
  )
  return <CustomMindmapSkinsContext.Provider value={contextValue}>{props.children}</CustomMindmapSkinsContext.Provider>
}

/** 读取全局自定义导图皮肤集合及写入操作；脱离主壳独立渲染时安全回退空集合。 */
export function useCustomMindmapSkins(): CustomMindmapSkinsContextValue {
  return React.useContext(CustomMindmapSkinsContext)
}
