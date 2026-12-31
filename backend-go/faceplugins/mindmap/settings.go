package mindmap

import "fast-window-hypercortex-backend/faceplugin"

// settingsDeclaration 声明思维导图面的可配置项（后端为唯一声明源）。
func settingsDeclaration() []faceplugin.SettingField {
	return []faceplugin.SettingField{
		{
			Key:     "layout",
			Kind:    faceplugin.SettingKindEnum,
			Label:   "布局结构",
			Default: "logicalStructure",
			Options: []faceplugin.SettingOption{
				{Value: "logicalStructure", Label: "逻辑结构图"},
				{Value: "mindMap", Label: "思维导图"},
				{Value: "organizationStructure", Label: "组织结构图"},
				{Value: "timeline", Label: "时间轴"},
				{Value: "fishbone", Label: "鱼骨图"},
			},
		},
		{
			Key:               "theme",
			Kind:              faceplugin.SettingKindEnum,
			Label:             "主题",
			Default:           "default",
			AllowCustomPrefix: "custom:",
			Options: []faceplugin.SettingOption{
				{Value: "default", Label: "默认"},
				{Value: "dark", Label: "暗色"},
				{Value: "editorial-ink", Label: "刊物墨韵"},
				{Value: "botanical-sage", Label: "苔原松风"},
				{Value: "swiss-grid", Label: "瑞士网格"},
				{Value: "blueprint-draft", Label: "工程蓝图"},
				{Value: "kyoto-matcha", Label: "京都茶寮"},
				{Value: "sakura-porcelain", Label: "樱瓷清釉"},
				{Value: "nordic-fjord", Label: "北欧峡湾"},
				{Value: "terracotta-sun", Label: "陶土暖阳"},
				{Value: "lavender-studio", Label: "薰衣草画室"},
				{Value: "sketch-notebook", Label: "手账虚线"},
				{Value: "obsidian-gold", Label: "黑曜鎏金"},
				{Value: "midnight-blueprint", Label: "午夜蓝图"},
				{Value: "cyber-neon", Label: "霓虹赛博"},
				{Value: "forest-night", Label: "幽林萤火"},
				{Value: "aurora-slate", Label: "极光暮色"},
				{Value: "espresso-noir", Label: "炭焙咖啡"},
			},
		},
		{
			Key:     "rainbowLines",
			Kind:    faceplugin.SettingKindEnum,
			Label:   "彩虹线条",
			Default: "on",
			Options: []faceplugin.SettingOption{
				{Value: "on", Label: "开启"},
				{Value: "off", Label: "关闭"},
			},
		},
		{
			Key:             "scale",
			Kind:            faceplugin.SettingKindNumber,
			Label:           "默认缩放",
			GlobalLabel:     "全局默认缩放",
			Format:          "percent",
			Description:     "打开该面时的默认缩放，当前 {value}。",
			NoteDescription: "打开该面时的默认缩放；全局默认 {global}。",
			Default:         1.0,
			Min:             0.2,
			Max:             4,
			Step:            0.1,
		},
	}
}
