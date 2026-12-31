declare module 'simple-mind-map' {
  export type SimpleMindMapOptions = Record<string, unknown>

  export type SimpleMindMapNode = {
    uid?: string
    isRoot?: boolean
    dir?: string
    left?: number
    top?: number
    width?: number
    height?: number
    parent?: SimpleMindMapNode | null
    children?: SimpleMindMapNode[]
    group?: { node?: Node | null }
    getData(key: string): unknown
    getStyle?: (prop: string, root?: boolean) => string
    isUseCustomNodeContent?: () => boolean
    hasCustomPosition?: () => boolean
    reRender?: (recreateTypes?: string[], opt?: Record<string, unknown>) => boolean
    active?: (event?: unknown) => void
  }

  export type SimpleMindMapTextEditShowParams = {
    node: SimpleMindMapNode
    e?: Event | null
    isInserting?: boolean
    isFromKeyDown?: boolean
    isFromScale?: boolean
  }

  export type SimpleMindMapRenderer = {
    root: SimpleMindMapNode | null
    isRendering?: boolean
    activeNodeList?: SimpleMindMapNode[]
    layout?: {
      doLayout?: (callback: (root: SimpleMindMapNode) => void) => void
    } | null
    setLayout?: () => void
    beingCopyData?: unknown
    findNodeByUid(uid: string): SimpleMindMapNode | null
    expandToNodeUid?: (uid: string, callback?: () => void) => void
    clearActiveNodeList?: () => void
    clearActiveNodeListOnDrawClick?: (event: unknown, eventType?: string) => void
    addNodeToActiveList?: (node: SimpleMindMapNode, notEmitBefore?: boolean) => void
    removeNodeFromActiveList?: (node: SimpleMindMapNode) => void
    emitNodeActiveEvent?: (node?: SimpleMindMapNode | null) => void
    goTargetNode?: (node: string | SimpleMindMapNode, callback?: (target: SimpleMindMapNode) => void) => void
    moveNodeToCenter?: (node: SimpleMindMapNode | null | undefined, resetScale?: boolean) => void
    setRootNodeCenter?: () => void
    copy?: () => void
    cut?: () => void
    paste?: () => void
    renderTimer?: number | ReturnType<typeof setTimeout> | null
    emitNodeActiveEventTimer?: number | ReturnType<typeof setTimeout> | null
    textEdit?: {
      isShowTextEdit?: () => boolean
      getCurrentEditNode?: () => SimpleMindMapNode | null
      show?: (params: SimpleMindMapTextEditShowParams) => Promise<void> | void
      hideEditTextBox?: () => void
      updateTextEditNode?: () => void
    }
  }

  export default class MindMap {
    constructor(options: SimpleMindMapOptions)
    static usePlugin(plugin: unknown, opt?: Record<string, unknown>): typeof MindMap
    on(event: string, handler: (...args: any[]) => void): void
    off(event: string, handler: (...args: any[]) => void): void
    execCommand(command: string, ...args: unknown[]): void
    setData(data: unknown): void
    getData(withConfig?: boolean): unknown
    setLayout(layout: string, notRender?: boolean): void
    getLayout(): string
    setTheme(theme: string, notRender?: boolean): void
    setThemeConfig(config: Record<string, unknown>, notRender?: boolean): void
    setMode(mode: string): void
    render(callback?: (() => void) | null, source?: string): void
    reRender?(callback?: (() => void) | null, source?: string): void
    appendCss?(key: string, cssText: string): void
    resize(): void
    destroy(): void
    export?(type: string, isDownload?: boolean, name?: string, ...args: unknown[]): Promise<unknown>
    el?: HTMLElement | null
    width?: number
    height?: number
    opt?: {
      layout?: string
      readonly?: boolean
      resetScaleOnMoveNodeToCenter?: boolean
      useLeftKeySelectionRightKeyDrag?: boolean
      rainbowLinesConfig?: { open: boolean; colorsList?: string[] }
    }
    toPos?: (x: number, y: number) => { x: number; y: number }
    draw?: {
      transform: () => { scaleX: number; scaleY: number; translateX: number; translateY: number }
    }
    event?: {
      isLeftMousedown?: boolean
      isRightMousedown?: boolean
      isMiddleMousedown?: boolean
      mousemovePos?: { x: number; y: number }
      emit?: (event: string, ...args: unknown[]) => void
    }
    drag?: {
      isDragging?: boolean
      offsetX: number
      offsetY: number
      drawTransform?: { scaleX: number; scaleY: number; translateX: number; translateY: number }
    }
    select?: {
      isMousedown?: boolean
      isSelecting?: boolean
      mouseDownX?: number
      mouseDownY?: number
      mouseMoveX?: number
      mouseMoveY?: number
      checkInNodes?: () => void
      onMousedown?: (event: MouseEvent) => void
      onMouseup?: () => void
    }
    editNodeClassList?: string[]
    keyCommand?: {
      addShortcut?: (key: string, fn: () => void) => void
      removeShortcut?: (key: string, fn?: () => void) => void
    }
    keyboardNavigation?: {
      focus?: (dir: string) => void
    }
    command?: {
      add?: (name: string, fn: (...args: any[]) => void) => void
      remove?: (name: string, fn?: (...args: any[]) => void) => void
      pause?: () => void
      recovery?: () => void
      originAddHistory?: () => void
    }
    associativeLine?: {
      createLine?: (fromNode: SimpleMindMapNode) => void
    }
    rainbowLines?: {
      updateRainLinesConfig?: (config: { open: boolean; colorsList?: string[] }) => void
    }
    renderer: SimpleMindMapRenderer
    view: {
      scale: number
      x: number
      y: number
      sx: number
      sy: number
      firstDrag?: boolean
      setScale(scale: number, cx?: number, cy?: number): void
      fit(getRbox?: unknown, enlarge?: boolean, fitPadding?: number): void
      transform?: () => void
      emitEvent?: (type: 'scale' | 'translate') => void
      scaleInCenter?: (scale: number, cx?: number, cy?: number) => void
    }
  }
}

declare module 'simple-mind-map/src/plugins/Drag.js' {
  const plugin: unknown
  export default plugin
}

declare module 'simple-mind-map/src/plugins/Select.js' {
  const plugin: unknown
  export default plugin
}

declare module 'simple-mind-map/src/plugins/MindMapLayoutPro.js' {
  const plugin: unknown
  export default plugin
}

declare module 'simple-mind-map/src/plugins/KeyboardNavigation.js' {
  const plugin: unknown
  export default plugin
}

declare module 'simple-mind-map/src/plugins/AssociativeLine.js' {
  const plugin: unknown
  export default plugin
}

declare module 'simple-mind-map/src/plugins/OuterFrame.js' {
  const plugin: unknown
  export default plugin
}

declare module 'simple-mind-map/src/plugins/RainbowLines.js' {
  const plugin: unknown
  export default plugin
}

declare module 'simple-mind-map/src/plugins/Export.js' {
  const plugin: unknown
  export default plugin
}

declare module 'simple-mind-map/src/plugins/ExportXMind.js' {
  const plugin: unknown
  export default plugin
}
