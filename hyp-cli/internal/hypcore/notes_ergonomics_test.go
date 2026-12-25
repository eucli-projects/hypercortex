package hypcore

import (
	"reflect"
	"strings"
	"testing"
)

func TestParseNoteTargetClassifiesDirAndNoteID(t *testing.T) {
	cases := []struct {
		raw      string
		wantDir  string
		wantID   string
		wantFail bool
	}{
		{raw: "20261206182720610", wantID: "20261206182720610"},
		{raw: "note-1", wantID: "note-1"},
		{raw: "  20261206182720610  ", wantID: "20261206182720610"},
		{raw: "Notes/2026-12/20261206182720610", wantDir: "Notes/2026-12/20261206182720610"},
		{raw: `Notes\2026-12\20261206182720610`, wantDir: "Notes/2026-12/20261206182720610"},
		{raw: "", wantFail: true},
		{raw: "   ", wantFail: true},
	}
	for _, tc := range cases {
		got, err := ParseNoteTarget(tc.raw)
		if tc.wantFail {
			if err == nil {
				t.Fatalf("ParseNoteTarget(%q) expected error, got %#v", tc.raw, got)
			}
			continue
		}
		if err != nil {
			t.Fatalf("ParseNoteTarget(%q) unexpected error: %v", tc.raw, err)
		}
		if got.Dir != tc.wantDir || got.NoteID != tc.wantID {
			t.Fatalf("ParseNoteTarget(%q) = %#v, want dir=%q id=%q", tc.raw, got, tc.wantDir, tc.wantID)
		}
	}
}

func TestExecuteReadNotesMixedTargetsAndDedup(t *testing.T) {
	manifest1 := map[string]any{
		"schemaVersion": 2, "id": "20261206182720610", "title": "笔记甲",
		"description": "简介甲", "tags": []any{"标签一"}, "createdAtMs": 1000, "updatedAtMs": 2000,
		"faceOrder": []any{"text"},
		"faces":     map[string]any{"text": map[string]any{"id": "text", "kind": "markdown", "title": "文本", "file": "text.md"}},
	}
	manifest2 := map[string]any{
		"schemaVersion": 2, "id": "20261207112233445", "title": "笔记乙",
		"createdAtMs": 1500, "updatedAtMs": 3000,
		"faceOrder": []any{"text", "html"},
		"faces": map[string]any{
			"text": map[string]any{"id": "text", "kind": "markdown", "title": "文本", "file": "text.md"},
			"html": map[string]any{"id": "html", "kind": "html", "title": "网页", "file": "html-view.html"},
		},
	}
	f := newFixture(t, map[string][]any{
		"hypercortex.notes.loadIndex": {map[string]any{
			"version": 2,
			"notes": map[string]any{
				"20261206182720610": map[string]any{"id": "20261206182720610", "dir": "Notes/2026-12/20261206182720610", "title": "笔记甲"},
				"20261207112233445": map[string]any{"id": "20261207112233445", "dir": "Notes/2026-12/20261207112233445", "title": "笔记乙"},
			},
		}},
		"hypercortex.notes.loadManifest": {manifest1, manifest2},
		"hypercortex.notes.loadFace": {
			map[string]any{"id": "text", "noteId": "20261206182720610", "face": map[string]any{"id": "text", "kind": "markdown", "title": "文本"}, "content": "甲正文一\n甲正文二", "exists": true},
			map[string]any{"id": "text", "noteId": "20261207112233445", "face": map[string]any{"id": "text", "kind": "markdown", "title": "文本"}, "content": "乙正文", "exists": true},
			map[string]any{"id": "html", "noteId": "20261207112233445", "face": map[string]any{"id": "html", "kind": "html", "title": "网页"}, "content": "", "exists": false},
		},
	})
	f.setRepos(twoReposJSON(f.server.URL))

	// 混合传纯数字 noteId、完整 dir 以及指向同一篇的重复项：去重后按首次出现顺序读 2 篇。
	result := execute(t, f.input(map[string]any{
		"action":  ActionReadNotes,
		"targets": []any{"20261206182720610", "Notes/2026-12/20261207112233445", "Notes/2026-12/20261206182720610"},
	}))
	requireSuccess(t, result)
	for _, fragment := range []string{"批量读取笔记（共 2 篇）", "## 笔记：笔记甲", "甲正文一", "---", "## 笔记：笔记乙", "乙正文", "（空）", "action=read_notes", "count=2", "totalLines=3"} {
		if !strings.Contains(result.Content, fragment) {
			t.Fatalf("content missing %q: %q", fragment, result.Content)
		}
	}
	// loadIndex 只调用 1 次，manifest 只读 2 次（重复项去重不重读）。
	calls := f.callList()
	if len(calls) != 6 || calls[0].Method != "hypercortex.notes.loadIndex" {
		t.Fatalf("unexpected rpc calls: %#v", calls)
	}
	data := result.Metadata["data"].(map[string]any)
	items := data["items"].([]batchReadNoteItem)
	if len(items) != 2 || items[0].NoteID != "20261206182720610" || items[1].NoteID != "20261207112233445" {
		t.Fatalf("items = %#v", items)
	}
	if data["rawContent"] != "甲正文一\n甲正文二\n\n乙正文" {
		t.Fatalf("rawContent = %#v", data["rawContent"])
	}
}

func TestExecuteReadNotesFolderDirectAndRecursive(t *testing.T) {
	favDoc := map[string]any{
		"version": 1, "rootFolderId": "root", "updatedAtMs": 5000,
		"folders": map[string]any{
			"root":   map[string]any{"id": "root", "title": "根目录"},
			"design": map[string]any{"id": "design", "title": "设计"},
			"sub":    map[string]any{"id": "sub", "title": "子设计"},
		},
		"refsByFolderId": map[string]any{
			"root": []any{map[string]any{"id": "rf0", "folderId": "root", "kind": "folder", "targetId": "design"}},
			"design": []any{
				map[string]any{"id": "r1", "folderId": "design", "kind": "note", "targetId": "n1"},
				map[string]any{"id": "r2", "folderId": "design", "kind": "asset", "targetId": "pic.png"},
				map[string]any{"id": "r3", "folderId": "design", "kind": "folder", "targetId": "sub"},
			},
			"sub": []any{
				map[string]any{"id": "r4", "folderId": "sub", "kind": "note", "targetId": "n2"},
				// 环引用回 design 与重复引用 n1：均应安全去重不死循环。
				map[string]any{"id": "r5", "folderId": "sub", "kind": "folder", "targetId": "design"},
				map[string]any{"id": "r6", "folderId": "sub", "kind": "note", "targetId": "n1"},
			},
		},
	}
	index := map[string]any{
		"version": 2,
		"notes": map[string]any{
			"n1": map[string]any{"id": "n1", "dir": "Notes/2026-12/n1", "title": "设计一"},
			"n2": map[string]any{"id": "n2", "dir": "Notes/2026-12/n2", "title": "子设计二"},
		},
	}
	m1 := map[string]any{
		"schemaVersion": 2, "id": "n1", "title": "设计一", "updatedAtMs": 1000,
		"faceOrder": []any{"text"},
		"faces":     map[string]any{"text": map[string]any{"id": "text", "kind": "markdown", "title": "文本", "file": "text.md"}},
	}
	m2 := map[string]any{
		"schemaVersion": 2, "id": "n2", "title": "子设计二", "updatedAtMs": 2000,
		"faceOrder": []any{"text"},
		"faces":     map[string]any{"text": map[string]any{"id": "text", "kind": "markdown", "title": "文本", "file": "text.md"}},
	}
	f1 := map[string]any{"id": "text", "noteId": "n1", "face": map[string]any{"id": "text", "kind": "markdown", "title": "文本"}, "content": "直属正文", "exists": true}
	f2 := map[string]any{"id": "text", "noteId": "n2", "face": map[string]any{"id": "text", "kind": "markdown", "title": "文本"}, "content": "子夹正文", "exists": true}

	// 1. 非递归：仅读 design 的直属笔记 n1（忽略附件与子夹）。
	direct := newFixture(t, map[string][]any{
		"hypercortex.favorites.tryLoad":  {favDoc},
		"hypercortex.notes.loadIndex":    {index},
		"hypercortex.notes.loadManifest": {m1},
		"hypercortex.notes.loadFace":     {f1},
	})
	direct.setRepos(twoReposJSON(direct.server.URL))
	resDirect := execute(t, direct.input(map[string]any{"action": ActionReadNotes, "folderId": "design"}))
	requireSuccess(t, resDirect)
	if resDirect.Metadata["count"] != 1 || resDirect.Metadata["folderId"] != "design" {
		t.Fatalf("direct metadata = %#v", resDirect.Metadata)
	}
	if !strings.Contains(resDirect.Content, "直属正文") || strings.Contains(resDirect.Content, "子夹正文") {
		t.Fatalf("direct content unexpected: %q", resDirect.Content)
	}

	// 2. 递归：读 design + sub，环引用安全跳过且重复引用去重，顺序为 [n1, n2]。
	rec := newFixture(t, map[string][]any{
		"hypercortex.favorites.tryLoad":  {favDoc},
		"hypercortex.notes.loadIndex":    {index},
		"hypercortex.notes.loadManifest": {m1, m2},
		"hypercortex.notes.loadFace":     {f1, f2},
	})
	rec.setRepos(twoReposJSON(rec.server.URL))
	resRec := execute(t, rec.input(map[string]any{"action": ActionReadNotes, "folderId": "design", "recursive": true}))
	requireSuccess(t, resRec)
	data := resRec.Metadata["data"].(map[string]any)
	items := data["items"].([]batchReadNoteItem)
	if len(items) != 2 || items[0].NoteID != "n1" || items[1].NoteID != "n2" || data["recursive"] != true {
		t.Fatalf("recursive data = %#v", data)
	}
	if !strings.Contains(resRec.Content, "recursive=true") || !strings.Contains(resRec.Content, "子夹正文") {
		t.Fatalf("recursive content = %q", resRec.Content)
	}
}

func TestExecuteReadNotesEmptyFolderSucceedsWithEmptyArray(t *testing.T) {
	favDoc := map[string]any{
		"version": 1, "rootFolderId": "root", "updatedAtMs": 1000,
		"folders": map[string]any{
			"root":  map[string]any{"id": "root", "title": "根目录"},
			"empty": map[string]any{"id": "empty", "title": "空夹"},
			"child": map[string]any{"id": "child", "title": "子夹"},
		},
		"refsByFolderId": map[string]any{
			"root":  []any{},
			"empty": []any{map[string]any{"id": "rf", "folderId": "empty", "kind": "folder", "targetId": "child"}},
			"child": []any{},
		},
	}
	f := newFixture(t, map[string][]any{"hypercortex.favorites.tryLoad": {favDoc}})
	f.setRepos(twoReposJSON(f.server.URL))

	res := execute(t, f.input(map[string]any{"action": ActionReadNotes, "folderId": "empty"}))
	requireSuccess(t, res)
	if res.Metadata["count"] != 0 {
		t.Fatalf("metadata = %#v", res.Metadata)
	}
	data := res.Metadata["data"].(map[string]any)
	items := data["items"].([]batchReadNoteItem)
	if items == nil || len(items) != 0 {
		t.Fatalf("items = %#v, want empty non-nil slice", items)
	}
	if !strings.Contains(res.Content, "--recursive") {
		t.Fatalf("empty folder with subfolder should hint --recursive: %q", res.Content)
	}
	// 无笔记时不发多余的 loadIndex / loadManifest 请求。
	if len(f.callList()) != 1 {
		t.Fatalf("calls = %#v", f.callList())
	}
}

func TestExecuteReadNotesFailsFastOnErrorsAndConflicts(t *testing.T) {
	// 1. 参数校验冲突：targets 与 folderId 互斥、recursive 缺 folderId、全缺参数、空 targets。
	f := newFixture(t, nil)
	f.setRepos(twoReposJSON(f.server.URL))
	for _, args := range []map[string]any{
		{"action": ActionReadNotes},
		{"action": ActionReadNotes, "targets": []any{}},
		{"action": ActionReadNotes, "targets": []any{"n1"}, "folderId": "f1"},
		{"action": ActionReadNotes, "targets": []any{"n1"}, "recursive": true},
	} {
		res := execute(t, f.input(args))
		requireFailure(t, res, "")
		if res.Metadata["code"] != CodeInvalidArgument && res.Metadata["code"] != CodeMissingRequiredArgument {
			t.Fatalf("args=%#v => metadata=%#v", args, res.Metadata)
		}
	}
	if len(f.callList()) != 0 {
		t.Fatalf("validation must fail before RPC, calls=%#v", f.callList())
	}

	// 2. targets 中任一条找不到即快速失败报 NOTE_NOT_FOUND。
	missingTarget := newFixture(t, map[string][]any{
		"hypercortex.notes.loadIndex": {map[string]any{
			"version": 2,
			"notes":   map[string]any{"n1": map[string]any{"id": "n1", "dir": "Notes/2026-12/n1"}},
		}},
	})
	missingTarget.setRepos(twoReposJSON(missingTarget.server.URL))
	resMissing := execute(t, missingTarget.input(map[string]any{"action": ActionReadNotes, "targets": []any{"n1", "ghost"}}))
	requireFailure(t, resMissing, "ghost")
	if resMissing.Metadata["code"] != CodeNoteNotFound {
		t.Fatalf("metadata = %#v", resMissing.Metadata)
	}

	// 3. folderId 不存在报 FOLDER_NOT_FOUND。
	missingFolder := newFixture(t, map[string][]any{
		"hypercortex.favorites.tryLoad": {map[string]any{
			"version": 1, "rootFolderId": "root",
			"folders": map[string]any{"root": map[string]any{"id": "root", "title": "根"}},
		}},
	})
	missingFolder.setRepos(twoReposJSON(missingFolder.server.URL))
	resFolder := execute(t, missingFolder.input(map[string]any{"action": ActionReadNotes, "folderId": "nope"}))
	requireFailure(t, resFolder, "nope")
	if resFolder.Metadata["code"] != CodeFolderNotFound {
		t.Fatalf("metadata = %#v", resFolder.Metadata)
	}

	// 4. 收藏夹内存在悬空笔记引用时快速失败报 NOTE_NOT_FOUND（不静默跳过）。
	dangling := newFixture(t, map[string][]any{
		"hypercortex.favorites.tryLoad": {map[string]any{
			"version": 1, "rootFolderId": "root",
			"folders": map[string]any{"root": map[string]any{"id": "root", "title": "根"}},
			"refsByFolderId": map[string]any{
				"root": []any{map[string]any{"id": "r1", "folderId": "root", "kind": "note", "targetId": "deleted-note"}},
			},
		}},
		"hypercortex.notes.loadIndex": {map[string]any{"version": 2, "notes": map[string]any{}}},
	})
	dangling.setRepos(twoReposJSON(dangling.server.URL))
	resDangling := execute(t, dangling.input(map[string]any{"action": ActionReadNotes, "folderId": "root"}))
	requireFailure(t, resDangling, "deleted-note")
	if resDangling.Metadata["code"] != CodeNoteNotFound {
		t.Fatalf("metadata = %#v", resDangling.Metadata)
	}
}

func TestExecuteReadNotesHonorsMaxOutputChars(t *testing.T) {
	manifest := map[string]any{
		"schemaVersion": 2, "id": "n1", "title": "长笔记", "updatedAtMs": 2000,
		"faceOrder": []any{"text"},
		"faces":     map[string]any{"text": map[string]any{"id": "text", "kind": "markdown", "title": "文本", "file": "text.md"}},
	}
	longFace := map[string]any{
		"id": "text", "noteId": "n1",
		"face":    map[string]any{"id": "text", "kind": "markdown", "title": "文本"},
		"content": strings.Repeat("这是一行很长的批量正文内容\n", 30),
		"exists":  true,
	}

	// 1. 预算连批量头部都装不下 -> OUTPUT_BUDGET_TOO_SMALL。
	tiny := newFixture(t, map[string][]any{
		"hypercortex.notes.loadManifest": {manifest},
		"hypercortex.notes.loadFace":     {longFace},
	})
	tiny.setRepos(twoReposJSON(tiny.server.URL))
	resTiny := execute(t, tiny.input(map[string]any{
		"action":         ActionReadNotes,
		"targets":        []any{"Notes/2026-12/n1"},
		"maxOutputChars": 15,
	}))
	requireFailure(t, resTiny, "预算过小")
	if resTiny.Metadata["code"] != CodeOutputBudgetTooSmall {
		t.Fatalf("metadata = %#v", resTiny.Metadata)
	}

	// 2. 适中预算 -> 按行优雅截断并标注 truncated=true + 行动提示。
	tight := newFixture(t, map[string][]any{
		"hypercortex.notes.loadManifest": {manifest},
		"hypercortex.notes.loadFace":     {longFace},
	})
	tight.setRepos(twoReposJSON(tight.server.URL))
	resTight := execute(t, tight.input(map[string]any{
		"action":         ActionReadNotes,
		"targets":        []any{"Notes/2026-12/n1"},
		"maxOutputChars": 180,
	}))
	requireSuccess(t, resTight)
	if resTight.Metadata["truncated"] != true || !strings.Contains(resTight.Content, "truncated=true") {
		t.Fatalf("tight metadata=%#v content=%q", resTight.Metadata, resTight.Content)
	}
	body, _ := SplitEnvelope(resTight.Content)
	if len([]rune(body)) > 180 {
		t.Fatalf("body runes = %d, want <= 180", len([]rune(body)))
	}
	data := resTight.Metadata["data"].(map[string]any)
	if data["truncated"] != true {
		t.Fatalf("data.truncated = %#v", data["truncated"])
	}
}

func TestExecuteSearchNotesUnfiledAndSortNewBackend(t *testing.T) {
	f := newFixture(t, map[string][]any{
		"hypercortex.search.query": {map[string]any{
			"kinds":            []any{map[string]any{"kind": "markdown", "label": "文本"}},
			"appliedFaceKinds": []any{},
			"appliedUnfiled":   true,
			"appliedSort":      "updated-asc",
			"total":            2,
			"items": []any{
				map[string]any{"noteId": "n-old", "title": "旧孤儿", "dir": "Notes/2026-12/n-old", "updatedAtMs": 1000},
				map[string]any{"noteId": "n-new", "title": "新孤儿", "dir": "Notes/2026-12/n-new", "updatedAtMs": 2000},
			},
		}},
	})
	f.setRepos(twoReposJSON(f.server.URL))

	res := execute(t, f.input(map[string]any{
		"action":  ActionSearchNotes,
		"unfiled": true,
		"sort":    "updated-asc",
		"limit":   10,
	}))
	requireSuccess(t, res)
	// 新版后端生效时只发 1 次 RPC，绝不冗余拉收藏夹。
	calls := f.callList()
	if len(calls) != 1 || calls[0].Method != "hypercortex.search.query" {
		t.Fatalf("calls = %#v", calls)
	}
	if calls[0].Params["unfiled"] != true || calls[0].Params["sort"] != "updated-asc" {
		t.Fatalf("params = %#v", calls[0].Params)
	}
	for _, fragment := range []string{"未归夹", "按更新时间正序", "unfiled=true", "sort=updated-asc"} {
		if !strings.Contains(res.Content, fragment) {
			t.Fatalf("content missing %q: %q", fragment, res.Content)
		}
	}
	data := res.Metadata["data"].(map[string]any)
	if data["unfiled"] != true || data["sort"] != "updated-asc" {
		t.Fatalf("data = %#v", data)
	}
}

// TestExecuteSearchNotesUnfiledAndSortOldBackendCompat 验证面对尚未升级的旧版运行中服务端
// （不返回 appliedUnfiled / appliedSort）时，CLI 通过标准 RPC 精确过滤、排序与分页，
// 绝不静默返回未过滤或错序的假结果，且任一 RPC 失败都快速失败不吞错。
func TestExecuteSearchNotesUnfiledAndSortOldBackendCompat(t *testing.T) {
	allHits := []any{
		map[string]any{"noteId": "n-filed", "title": "已归夹", "dir": "Notes/2026-12/n-filed", "updatedAtMs": 4000},
		map[string]any{"noteId": "n-orphan-new", "title": "孤儿新", "dir": "Notes/2026-12/n-orphan-new", "updatedAtMs": 3000},
		map[string]any{"noteId": "n-orphan-mid", "title": "孤儿中", "dir": "Notes/2026-12/n-orphan-mid", "updatedAtMs": 2000},
		map[string]any{"noteId": "n-orphan-old", "title": "孤儿旧", "dir": "Notes/2026-12/n-orphan-old", "updatedAtMs": 1000},
	}
	f := newFixture(t, map[string][]any{
		// 首次调用带 limit=2 offset=1，旧后端忽略 unfiled/sort 并只返回未过滤切片；
		// 随后兼容通道拉取全量（offset=0）并加载收藏夹精确过滤与排序分页。
		"hypercortex.search.query": {
			map[string]any{"kinds": []any{}, "total": 4, "items": allHits[1:3]},
			map[string]any{"kinds": []any{}, "total": 4, "items": allHits},
		},
		"hypercortex.favorites.tryLoad": {map[string]any{
			"version": 1, "rootFolderId": "root",
			"folders": map[string]any{"root": map[string]any{"id": "root", "title": "根"}},
			"refsByFolderId": map[string][]any{
				"root": {map[string]any{"id": "r1", "folderId": "root", "kind": "note", "targetId": "n-filed"}},
			},
		}},
	})
	f.setRepos(twoReposJSON(f.server.URL))

	res := execute(t, f.input(map[string]any{
		"action":  ActionSearchNotes,
		"unfiled": true,
		"sort":    "updated-asc",
		"limit":   1,
		"offset":  1,
	}))
	requireSuccess(t, res)
	data := res.Metadata["data"].(map[string]any)
	items := data["items"].([]noteSearchHit)
	if data["total"] != 3 || len(items) != 1 || items[0].NoteID != "n-orphan-mid" {
		t.Fatalf("compat result = total:%v items:%#v", data["total"], items)
	}
	if data["nextOffset"] != 2 || !strings.Contains(res.Content, "nextOffset=2") {
		t.Fatalf("compat nextOffset = %v content=%q", data["nextOffset"], res.Content)
	}

	// 旧后端兼容路径中 favorites.tryLoad 失败必须快速失败，绝不静默当成「无收藏夹」。
	brokenFav := newFixture(t, map[string][]any{
		"hypercortex.search.query": {map[string]any{"kinds": []any{}, "total": 1, "items": allHits[:1]}},
	})
	brokenFav.failures["hypercortex.favorites.tryLoad"] = "收藏夹读取失败"
	brokenFav.setRepos(twoReposJSON(brokenFav.server.URL))
	failRes := execute(t, brokenFav.input(map[string]any{"action": ActionSearchNotes, "unfiled": true}))
	requireFailure(t, failRes, "收藏夹读取失败")
}

func TestExecuteSearchNotesValidationRejectsConflictsAndInvalidSort(t *testing.T) {
	f := newFixture(t, nil)
	f.setRepos(twoReposJSON(f.server.URL))

	// unfiled + folderId 互斥。
	res := execute(t, f.input(map[string]any{"action": ActionSearchNotes, "unfiled": true, "folderId": "f1"}))
	requireFailure(t, res, "folderId")
	if res.Metadata["code"] != CodeInvalidArgument {
		t.Fatalf("metadata = %#v", res.Metadata)
	}

	// 非法 sort。
	res = execute(t, f.input(map[string]any{"action": ActionSearchNotes, "sort": "bogus"}))
	requireFailure(t, res, "bogus")
	if res.Metadata["code"] != CodeInvalidArgument {
		t.Fatalf("metadata = %#v", res.Metadata)
	}

	// sort=updated-desc 归一为 updated。
	got, err := NormalizeNoteSearchSort("updated-desc")
	if err != nil || got != "updated" {
		t.Fatalf("NormalizeNoteSearchSort(updated-desc) = %q, %v", got, err)
	}
	if len(f.callList()) != 0 {
		t.Fatalf("validation must fail before RPC, calls=%#v", f.callList())
	}
}

func TestAllActionsIncludesReadNotes(t *testing.T) {
	actions := AllActions()
	found := false
	for _, a := range actions {
		if a == ActionReadNotes {
			found = true
			break
		}
	}
	if !found {
		t.Fatalf("AllActions() missing %q: %v", ActionReadNotes, actions)
	}
	params, ok := ActionParamNames(ActionSearchNotes)
	if !ok {
		t.Fatal("ActionSearchNotes not registered")
	}
	wantExtra := []string{"unfiled", "sort"}
	for _, want := range wantExtra {
		if !reflect.DeepEqual(filterParam(params, want), []string{want}) {
			t.Fatalf("search_notes params %v missing %q", params, want)
		}
	}
}

func filterParam(list []string, target string) []string {
	out := []string{}
	for _, item := range list {
		if item == target {
			out = append(out, item)
		}
	}
	return out
}
