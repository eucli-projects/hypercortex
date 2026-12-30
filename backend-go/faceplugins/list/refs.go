package list

import "fast-window-hypercortex-backend/faceplugin"

// ExtractRefs 遍历列表面一级与二级条目正文，提取系统引用占位符。
func ExtractRefs(content string) []faceplugin.Ref {
	doc, ok := parseDocument(content)
	if !ok {
		return nil
	}
	refs := []faceplugin.Ref{}
	walkTexts(doc, func(text string) {
		refs = append(refs, faceplugin.ExtractPlaceholderRefs(text)...)
	})
	return faceplugin.UniqueRefs(refs)
}
