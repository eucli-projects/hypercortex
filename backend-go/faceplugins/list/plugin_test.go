package list

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestListPluginDeclarationAndEmptyContent(t *testing.T) {
	plugin := Plugin()
	if plugin.Kind != "list" || plugin.Label != "列表" || plugin.DefaultFaceID != "list" || plugin.DefaultFileName != "list.json" {
		t.Fatalf("unexpected declaration: %+v", plugin)
	}
	if !plugin.Capabilities.Editable || !plugin.Capabilities.Searchable || !plugin.Capabilities.Previewable || !plugin.Capabilities.Creatable || !plugin.Capabilities.Deletable {
		t.Fatalf("unexpected capabilities: %+v", plugin)
	}

	empty := plugin.EmptyContent("n1", "笔记")
	if strings.Contains(empty, `"expanded"`) || strings.Contains(empty, `"collapsed"`) {
		t.Fatalf("empty content must not persist transient expand/collapse fields: %s", empty)
	}
	var doc document
	if err := json.Unmarshal([]byte(empty), &doc); err != nil {
		t.Fatalf("empty content invalid json: %v (%s)", err, empty)
	}
	if doc.Version != 1 || len(doc.Items) != 1 || doc.Items[0].Text != "" {
		t.Fatalf("unexpected initial document: %+v", doc)
	}
}

func TestListPluginSettingsNormalization(t *testing.T) {
	plugin := Plugin()
	if len(plugin.Settings) != 1 {
		t.Fatalf("settings len = %d, want 1", len(plugin.Settings))
	}
	field := plugin.Settings[0]
	if field.Key != "maxVisibleLines" || field.Default != float64(20) || field.Min != float64(3) || field.Max != float64(100) || field.Step != float64(1) || field.Format != "lines" {
		t.Fatalf("unexpected maxVisibleLines field: %+v", field)
	}

	valid := plugin.NormalizeSettings(map[string]any{"maxVisibleLines": 12.6, "unknown": "x"})
	if valid["maxVisibleLines"] != float64(13) {
		t.Fatalf("valid settings = %#v, want rounded 13", valid)
	}
	if _, exists := valid["unknown"]; exists {
		t.Fatalf("unknown key should be stripped: %#v", valid)
	}

	invalid := plugin.NormalizeSettings(map[string]any{"maxVisibleLines": 2})
	if _, exists := invalid["maxVisibleLines"]; exists {
		t.Fatalf("out-of-range value should be ignored: %#v", invalid)
	}
}

func TestListPluginSearchTextAndRefs(t *testing.T) {
	plugin := Plugin()
	cleanContent := `{"version":1,"items":[{"id":"i1","text":"主条 [[note_id=n2]]","tone":"clay","children":[{"id":"c1","text":"子条 [[note_id=n3|face=mindmap]]","tone":"sage"}]}]}`
	legacyContent := `{"version":1,"items":[{"id":"i1","text":"主条 [[note_id=n2]]","tone":"clay","expanded":true,"children":[{"id":"c1","text":"子条 [[note_id=n3|face=mindmap]]","tone":"sage","collapsed":false}]}]}`

	for name, content := range map[string]string{"clean": cleanContent, "legacy": legacyContent} {
		search := plugin.SearchText(content)
		if !strings.Contains(search, "主条") || !strings.Contains(search, "子条") {
			t.Fatalf("[%s] search text missing items: %q", name, search)
		}

		refs := plugin.ExtractRefs(content)
		if len(refs) != 2 || refs[0].NoteID != "n2" || refs[1].NoteID != "n3" || refs[1].FaceID != "mindmap" {
			t.Fatalf("[%s] refs = %#v", name, refs)
		}
	}
}
