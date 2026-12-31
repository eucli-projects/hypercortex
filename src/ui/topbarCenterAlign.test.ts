// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { computeTopbarCenterShift, createTopbarCenterAlignController } from './topbarCenterAlign'

describe('topbarCenterAlign 顶部栏跨面胶囊相对笔记显示区居中', () => {
  it('左右顶栏宽度不对称时，将跨面胶囊精确拉回笔记显示区中点', () => {
    // 窗口 1440px，左侧仅仓库按钮 128px，右侧按钮簇 468px（走廊 128..972，宽 844，默认中点 550）
    // 左右侧边栏都收起（各 48px），笔记显示区中点为 720 -> 需右移 170px
    expect(
      computeTopbarCenterShift({
        toolbarLeft: 0,
        toolbarWidth: 1440,
        corridorLeft: 128,
        corridorWidth: 844,
        contentWidth: 220,
        stageCenterX: 720,
      }),
    ).toBe(170)

    // 右侧边栏展开（280px），左侧收起（48px），笔记显示区 48..1160，中点 604 -> 需右移 54px
    expect(
      computeTopbarCenterShift({
        toolbarLeft: 0,
        toolbarWidth: 1440,
        corridorLeft: 128,
        corridorWidth: 844,
        contentWidth: 220,
        stageCenterX: 604,
      }),
    ).toBe(54)

    // 左侧边栏展开（280px），右侧收起（48px），笔记显示区 280..1392，中点 836 -> 需右移 286px
    expect(
      computeTopbarCenterShift({
        toolbarLeft: 0,
        toolbarWidth: 1440,
        corridorLeft: 128,
        corridorWidth: 844,
        contentWidth: 220,
        stageCenterX: 836,
      }),
    ).toBe(286)
  })

  it('目标中点靠近走廊边缘或窗口较窄时严格夹紧在走廊内部，绝不遮挡左右按钮', () => {
    // 胶囊宽 360，走廊宽 844，走廊默认中心 550，最大允许右移 = (844 - 360) / 2 = 242
    // 目标 836 对应理想右移 286，必须夹紧到 242
    expect(
      computeTopbarCenterShift({
        toolbarLeft: 0,
        toolbarWidth: 1440,
        corridorLeft: 128,
        corridorWidth: 844,
        contentWidth: 360,
        stageCenterX: 836,
      }),
    ).toBe(242)

    // 目标落到左侧按钮区域时夹紧到左边界 (-242)
    expect(
      computeTopbarCenterShift({
        toolbarLeft: 0,
        toolbarWidth: 1440,
        corridorLeft: 128,
        corridorWidth: 844,
        contentWidth: 360,
        stageCenterX: 200,
      }),
    ).toBe(-242)

    // 尺寸未就绪（0）时保持 0 偏移
    expect(
      computeTopbarCenterShift({
        toolbarLeft: 0,
        toolbarWidth: 0,
        corridorLeft: 0,
        corridorWidth: 0,
        contentWidth: 0,
        stageCenterX: null,
      }),
    ).toBe(0)
  })

  it('未传入笔记显示区时自动以顶部栏中点为居中基准，控制器能正确写入位移并安全注销', () => {
    expect(
      computeTopbarCenterShift({
        toolbarLeft: 0,
        toolbarWidth: 1200,
        corridorLeft: 120,
        corridorWidth: 640,
        contentWidth: 200,
        stageCenterX: null,
      }),
    ).toBe(160)

    const toolbar = document.createElement('div')
    const corridor = document.createElement('div')
    const faceBar = document.createElement('div')
    faceBar.setAttribute('data-note-face-bar', '1')
    corridor.appendChild(faceBar)
    const stage = document.createElement('div')

    toolbar.getBoundingClientRect = () => ({ left: 0, width: 1440 } as DOMRect)
    corridor.getBoundingClientRect = () => ({ left: 128, width: 844 } as DOMRect)
    faceBar.getBoundingClientRect = () => ({ left: 440, width: 220 } as DOMRect)
    stage.getBoundingClientRect = () => ({ left: 280, width: 1112 } as DOMRect)

    const controller = createTopbarCenterAlignController()
    controller.setToolbar(toolbar)
    controller.setCorridor(corridor)
    controller.setStage(stage)
    expect(faceBar.style.transform).toBe('translate3d(286px, 0, 0)')

    // 切换仓库时仅清理匹配的旧 stage，不会误伤新注册的 stage
    const otherStage = document.createElement('div')
    controller.clearStageIfMatch(otherStage)
    expect(faceBar.style.transform).toBe('translate3d(286px, 0, 0)')

    controller.clearStageIfMatch(stage)
    expect(faceBar.style.transform).toBe('translate3d(170px, 0, 0)')
    controller.dispose()
  })
})
