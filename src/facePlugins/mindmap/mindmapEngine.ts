import MindMap from 'simple-mind-map'
import AssociativeLine from 'simple-mind-map/src/plugins/AssociativeLine.js'
import Drag from 'simple-mind-map/src/plugins/Drag.js'
import Export from 'simple-mind-map/src/plugins/Export.js'
import ExportXMind from 'simple-mind-map/src/plugins/ExportXMind.js'
import KeyboardNavigation from 'simple-mind-map/src/plugins/KeyboardNavigation.js'
import MindMapLayoutPro from 'simple-mind-map/src/plugins/MindMapLayoutPro.js'
import OuterFrame from 'simple-mind-map/src/plugins/OuterFrame.js'
import RainbowLines from 'simple-mind-map/src/plugins/RainbowLines.js'
import Select from 'simple-mind-map/src/plugins/Select.js'
import 'simple-mind-map/dist/simpleMindMap.esm.css'

/**
 * 思维导图引擎装配：导图库为插件化架构，核心只带基础能力（增删改节点、概要、快捷键、撤销重做、
 * 展开收起、缩放平移、主题、文本编辑等均在核心），以下按本面能力面按需注册：
 * - Drag：节点拖拽（左键）。
 * - Select：左键框选多选。
 * - MindMapLayoutPro：思维导图布局的左右分支方向落数据，增删节点时分支不左右乱跳。
 * - KeyboardNavigation：键盘方向键（上下左右）切换选中节点（由严格方格导航与平滑跟随控制器接管）。
 * - AssociativeLine：跨分支关联线。
 * - OuterFrame：节点分组外框。
 * - RainbowLines：按一级分支自动彩色区分连线。
 * - Export / ExportXMind：导出 PNG / SVG / XMind。
 * 富文本插件会改变节点文本形态，影响面的纯文本引用/附件占位符与全文搜索语义，刻意不引入。
 */
MindMap.usePlugin(Drag)
MindMap.usePlugin(Select)
MindMap.usePlugin(MindMapLayoutPro)
MindMap.usePlugin(KeyboardNavigation)
MindMap.usePlugin(AssociativeLine)
MindMap.usePlugin(OuterFrame)
MindMap.usePlugin(RainbowLines)
MindMap.usePlugin(Export)
MindMap.usePlugin(ExportXMind)

export { MindMap }
