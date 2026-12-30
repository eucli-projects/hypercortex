// Package list 是列表面（list）的数据语义半包。
// 它只实现协议要求的内容语义，不感知宿主存储、索引与编排结构。
package list

import (
	"encoding/json"
	"strings"
)

type childItem struct {
	ID        string `json:"id"`
	Text      string `json:"text"`
	Tone      string `json:"tone"`
	Collapsed bool   `json:"collapsed"`
}

type listItem struct {
	ID       string      `json:"id"`
	Text     string      `json:"text"`
	Tone     string      `json:"tone"`
	Expanded bool        `json:"expanded"`
	Children []childItem `json:"children"`
}

type document struct {
	Version int        `json:"version"`
	Items   []listItem `json:"items"`
}

func parseDocument(content string) (document, bool) {
	var doc document
	if err := json.Unmarshal([]byte(content), &doc); err != nil {
		return document{}, false
	}
	return doc, true
}

func walkTexts(doc document, visit func(string)) {
	for i := range doc.Items {
		visit(doc.Items[i].Text)
		for j := range doc.Items[i].Children {
			visit(doc.Items[i].Children[j].Text)
		}
	}
}

// newDocument 生成包含 1 条空白起始条目的列表文档。
func newDocument() string {
	payload, err := json.Marshal(document{
		Version: 1,
		Items: []listItem{
			{
				ID:       "li_1",
				Text:     "",
				Tone:     "none",
				Expanded: false,
				Children: []childItem{},
			},
		},
	})
	if err != nil {
		return `{"version":1,"items":[{"id":"li_1","text":"","tone":"none","expanded":false,"children":[]}]}`
	}
	return string(payload)
}

func trimNotEmpty(text string) string {
	return strings.TrimSpace(text)
}
