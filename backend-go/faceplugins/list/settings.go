package list

import "fast-window-hypercortex-backend/faceplugin"

// settingsDeclaration 声明列表面的可配置项（后端为唯一声明源，前端据此自动渲染全局与笔记级设置）。
func settingsDeclaration() []faceplugin.SettingField {
	return []faceplugin.SettingField{
		{
			Key:             "maxVisibleLines",
			Kind:            faceplugin.SettingKindNumber,
			Label:           "条目内滚动行数上限",
			GlobalLabel:     "全局默认内滚动行数上限",
			Format:          "lines",
			Description:     "单个条目正文超过该行数后开启条内自定义滚动，当前 {value}。",
			NoteDescription: "单个条目正文超过该行数后开启条内自定义滚动；全局默认 {global}。",
			Default:         float64(20),
			Min:             float64(3),
			Max:             float64(100),
			Step:            float64(1),
		},
	}
}
