package list

import "strings"

// SearchText 遍历列表面一级与二级条目正文，拼成可搜文本。
func SearchText(content string) string {
	doc, ok := parseDocument(content)
	if !ok {
		return ""
	}
	parts := []string{}
	walkTexts(doc, func(text string) {
		if trimmed := trimNotEmpty(text); trimmed != "" {
			parts = append(parts, trimmed)
		}
	})
	return strings.Join(parts, "\n")
}
