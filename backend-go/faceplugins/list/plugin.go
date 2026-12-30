// Package list 是列表面（list）的数据语义半包。
// 它只实现协议要求的内容语义，不感知宿主存储、索引与编排结构。
package list

import (
	"bytes"
	"encoding/json"
	"math"
	"strings"

	"fast-window-hypercortex-backend/faceplugin"
)

// Plugin 返回列表面的协议声明与数据语义实现。
func Plugin() faceplugin.Plugin {
	return faceplugin.Plugin{
		ProtocolVersion: faceplugin.ProtocolVersion,
		Kind:            "list",
		Label:           "列表",
		DefaultFaceID:   "list",
		DefaultFileName: "list.json",
		Capabilities: faceplugin.Capabilities{
			Editable:    true,
			Searchable:  true,
			Previewable: true,
			Creatable:   true,
			Deletable:   true,
		},
		NormalizeContent:  normalizeContent,
		EmptyContent:      func(noteID string, noteTitle string) string { return newDocument() },
		NormalizeSettings: normalizeSettings,
		ExtractRefs:       ExtractRefs,
		SearchText:        SearchText,
		SettingsTitle:     "列表面设置",
		SettingsIntro:     "列表面的条目内滚动行数上限等默认配置。",
		Settings:          settingsDeclaration(),
	}
}

// normalizeContent 归一化内容：统一换行；合法 JSON 收敛为紧凑形态，非法则原样返回。
func normalizeContent(value string) string {
	value = strings.ReplaceAll(value, "\r\n", "\n")
	var buf bytes.Buffer
	if err := json.Compact(&buf, []byte(value)); err == nil {
		return buf.String()
	}
	return value
}

// normalizeSettings 按设置声明收敛合法值：数值取整并校验范围，未声明键直接丢弃。
func normalizeSettings(value map[string]any) map[string]any {
	out := map[string]any{}
	if value == nil {
		return out
	}
	for _, field := range settingsDeclaration() {
		raw, ok := value[field.Key]
		if !ok {
			continue
		}
		if field.Kind == faceplugin.SettingKindNumber {
			if n, valid := asNumber(raw); valid && !math.IsNaN(n) && !math.IsInf(n, 0) {
				rounded := math.Round(n)
				if rounded >= field.Min && rounded <= field.Max {
					out[field.Key] = rounded
				}
			}
		}
	}
	return out
}

func asNumber(value any) (float64, bool) {
	switch v := value.(type) {
	case float64:
		return v, true
	case int:
		return float64(v), true
	case int64:
		return float64(v), true
	case json.Number:
		f, err := v.Float64()
		return f, err == nil
	default:
		return 0, false
	}
}
