package cli

import (
	"strings"
	"testing"

	"hyp-cli/internal/hypcore"
)

// TestNoteReadPositionalNumericNoteIDAndFullDir 验证 `hyp note read` 位置参数原生兼容：
// 纯数字 noteId（如 20261206182720610）、普通 noteId 以及完整 dir 路径。
func TestNoteReadPositionalNumericNoteIDAndFullDir(t *testing.T) {
	manifest := map[string]any{
		"schemaVersion": 2, "id": "20261206182720610", "title": "收藏笔记", "updatedAtMs": 2000,
		"faceOrder": []any{"text"},
		"faces":     map[string]any{"text": map[string]any{"id": "text", "kind": "markdown", "title": "文本", "file": "text.md"}},
	}
	face := map[string]any{
		"id": "text", "noteId": "20261206182720610",
		"face":    map[string]any{"id": "text", "kind": "markdown", "title": "文本"},
		"content": "收藏直达正文", "exists": true,
	}

	// 1. 直接传纯数字 noteId 作为位置参数：走 noteId 解析并读正文，不再报 NOTE_NOT_FOUND。
	mID := newMockServer(t, map[string][]any{
		"hypercortex.search.query": {map[string]any{
			"total": 1,
			"items": []any{map[string]any{"noteId": "20261206182720610", "title": "收藏笔记", "dir": "Notes/2026-12/20261206182720610"}},
		}},
		"hypercortex.notes.loadManifest": {manifest},
		"hypercortex.notes.loadFace":     {face},
	})
	dataDir := setupPortableData(t, mID.srv.URL)
	code, out, errOut := runBaseCLI(t, mID, dataDir, "note", "read", "20261206182720610")
	if code != 0 || errOut != "" {
		t.Fatalf("positional noteId => code=%d out=%q err=%q", code, out, errOut)
	}
	if !strings.Contains(out, "收藏直达正文") || !strings.Contains(out, "dir：Notes/2026-12/20261206182720610") {
		t.Fatalf("unexpected output: %q", out)
	}
	if mID.calls[0].Method != "hypercortex.search.query" || mID.calls[0].Params["query"] != "20261206182720610" {
		t.Fatalf("expected noteId resolution via search.query, calls=%#v", mID.calls)
	}

	// 2. 直接传完整 dir 路径作为位置参数：直达 loadManifest，不发多余搜索请求。
	mDir := newMockServer(t, map[string][]any{
		"hypercortex.notes.loadManifest": {manifest},
		"hypercortex.notes.loadFace":     {face},
	})
	dirData := setupPortableData(t, mDir.srv.URL)
	code, out, errOut = runBaseCLI(t, mDir, dirData, "note", "read", "Notes/2026-12/20261206182720610")
	if code != 0 || errOut != "" || !strings.Contains(out, "收藏直达正文") {
		t.Fatalf("positional dir => code=%d out=%q err=%q", code, out, errOut)
	}
	if mDir.calls[0].Method != "hypercortex.notes.loadManifest" || mDir.calls[0].Params["packageDir"] != "Notes/2026-12/20261206182720610" {
		t.Fatalf("expected direct loadManifest, calls=%#v", mDir.calls)
	}

	// 3. 传不存在的纯数字 noteId：退出码 5 + NOTE_NOT_FOUND。
	mMissing := newMockServer(t, map[string][]any{
		"hypercortex.search.query": {map[string]any{"total": 0, "items": []any{}}},
	})
	missingData := setupPortableData(t, mMissing.srv.URL)
	code, _, errOut = runBaseCLI(t, mMissing, missingData, "note", "read", "20990101000000000")
	if code != ExitNotFound || !strings.Contains(errOut, "code=NOTE_NOT_FOUND") {
		t.Fatalf("missing numeric noteId => code=%d err=%q", code, errOut)
	}
}

// TestNoteReadBatchTargetsAndFolderCLI 验证批量读取 CLI 入口：
// 多位置参数、重复/逗号 --note-id、--folder-id（含/不含 --recursive）、Markdown 拼接、--json 数组与 --raw。
func TestNoteReadBatchTargetsAndFolderCLI(t *testing.T) {
	index := map[string]any{
		"version": 2,
		"notes": map[string]any{
			"20261206182720610": map[string]any{"id": "20261206182720610", "dir": "Notes/2026-12/20261206182720610", "title": "第一篇"},
			"20261207112233445": map[string]any{"id": "20261207112233445", "dir": "Notes/2026-12/20261207112233445", "title": "第二篇"},
		},
	}
	m1 := map[string]any{
		"schemaVersion": 2, "id": "20261206182720610", "title": "第一篇", "updatedAtMs": 2000,
		"faceOrder": []any{"text"},
		"faces":     map[string]any{"text": map[string]any{"id": "text", "kind": "markdown", "title": "文本", "file": "text.md"}},
	}
	m2 := map[string]any{
		"schemaVersion": 2, "id": "20261207112233445", "title": "第二篇", "updatedAtMs": 3000,
		"faceOrder": []any{"text"},
		"faces":     map[string]any{"text": map[string]any{"id": "text", "kind": "markdown", "title": "文本", "file": "text.md"}},
	}
	f1 := map[string]any{"id": "text", "noteId": "20261206182720610", "face": map[string]any{"id": "text", "kind": "markdown", "title": "文本"}, "content": "正文一", "exists": true}
	f2 := map[string]any{"id": "text", "noteId": "20261207112233445", "face": map[string]any{"id": "text", "kind": "markdown", "title": "文本"}, "content": "正文二", "exists": true}

	// 1. 多位置参数混合 noteId + dir，Markdown 拼接输出。
	m := newMockServer(t, map[string][]any{
		"hypercortex.notes.loadIndex":    {index},
		"hypercortex.notes.loadManifest": {m1, m2},
		"hypercortex.notes.loadFace":     {f1, f2},
	})
	dataDir := setupPortableData(t, m.srv.URL)
	code, out, errOut := runBaseCLI(t, m, dataDir, "note", "read", "20261206182720610", "Notes/2026-12/20261207112233445")
	if code != 0 || errOut != "" {
		t.Fatalf("batch positional => code=%d out=%q err=%q", code, out, errOut)
	}
	for _, fragment := range []string{"# 批量读取笔记（共 2 篇）", "## 笔记：第一篇", "正文一", "---", "## 笔记：第二篇", "正文二", "action=read_notes", "count=2"} {
		if !strings.Contains(out, fragment) {
			t.Fatalf("batch output missing %q: %q", fragment, out)
		}
	}

	// 2. --note-id 逗号/重复批量 + --json 结构化数组。
	mJSON := newMockServer(t, map[string][]any{
		"hypercortex.notes.loadIndex":    {index},
		"hypercortex.notes.loadManifest": {m1, m2},
		"hypercortex.notes.loadFace":     {f1, f2},
	})
	jsonDir := setupPortableData(t, mJSON.srv.URL)
	code, out, errOut = runBaseCLI(t, mJSON, jsonDir, "note", "read", "--note-id", "20261206182720610,20261207112233445", "--json")
	if code != 0 || errOut != "" {
		t.Fatalf("batch --note-id --json => code=%d out=%q err=%q", code, out, errOut)
	}
	parsed := decodeJSONOutput(t, out)
	if strings.Contains(parsed["content"].(string), "[hyp]") {
		t.Fatalf("json content must strip [hyp]: %q", parsed["content"])
	}
	data := parsed["data"].(map[string]any)
	items := data["items"].([]any)
	if len(items) != 2 || data["count"] != float64(2) {
		t.Fatalf("data = %#v", data)
	}
	if items[0].(map[string]any)["noteId"] != "20261206182720610" || items[1].(map[string]any)["noteId"] != "20261207112233445" {
		t.Fatalf("items = %#v", items)
	}

	// 3. --folder-id --recursive + --raw 输出纯净拼接正文。
	favDoc := map[string]any{
		"version": 1, "rootFolderId": "root",
		"folders": map[string]any{
			"root": map[string]any{"id": "root", "title": "根"},
			"f1":   map[string]any{"id": "f1", "title": "专题"},
			"f2":   map[string]any{"id": "f2", "title": "子专题"},
		},
		"refsByFolderId": map[string]any{
			"root": []any{},
			"f1": []any{
				map[string]any{"id": "r1", "folderId": "f1", "kind": "note", "targetId": "20261206182720610"},
				map[string]any{"id": "r2", "folderId": "f1", "kind": "folder", "targetId": "f2"},
			},
			"f2": []any{
				map[string]any{"id": "r3", "folderId": "f2", "kind": "note", "targetId": "20261207112233445"},
			},
		},
	}
	mFolder := newMockServer(t, map[string][]any{
		"hypercortex.favorites.tryLoad":  {favDoc},
		"hypercortex.notes.loadIndex":    {index},
		"hypercortex.notes.loadManifest": {m1, m2},
		"hypercortex.notes.loadFace":     {f1, f2},
	})
	folderDir := setupPortableData(t, mFolder.srv.URL)
	code, out, errOut = runBaseCLI(t, mFolder, folderDir, "note", "read", "--folder-id", "f1", "--recursive", "--raw")
	if code != 0 || errOut != "" {
		t.Fatalf("folder raw => code=%d out=%q err=%q", code, out, errOut)
	}
	if strings.TrimSpace(out) != "正文一\n\n正文二" {
		t.Fatalf("raw batch output = %q, want %q", out, "正文一\n\n正文二")
	}
}

// TestNoteReadBatchConflictAndErrorExitCodes 验证所有参数冲突与失败退出码语义（全走快速失败）。
func TestNoteReadBatchConflictAndErrorExitCodes(t *testing.T) {
	m := newMockServer(t, nil)
	dataDir := setupPortableData(t, m.srv.URL)

	usageCases := []struct {
		name string
		args []string
	}{
		{name: "缺少目标", args: []string{"note", "read"}},
		{name: "recursive 缺 folder-id", args: []string{"note", "read", "20261206182720610", "--recursive"}},
		{name: "folder-id 与位置参数冲突", args: []string{"note", "read", "--folder-id", "f1", "20261206182720610"}},
		{name: "folder-id 与 --note-id 冲突", args: []string{"note", "read", "--folder-id", "f1", "--note-id", "n1"}},
		{name: "folder-id 与 --dir 冲突", args: []string{"note", "read", "--folder-id", "f1", "--dir", "Notes/2026-12/n1"}},
		{name: "位置参数与 --note-id 冲突", args: []string{"note", "read", "n1", "--note-id", "n2"}},
		{name: "位置参数与 --dir 冲突", args: []string{"note", "read", "n1", "--dir", "Notes/2026-12/n2"}},
		{name: "批量不支持 --offset", args: []string{"note", "read", "n1", "n2", "--offset", "2"}},
		{name: "批量不支持 --limit", args: []string{"note", "read", "--folder-id", "f1", "--limit", "10"}},
		{name: "多 --dir 混 --note-id", args: []string{"note", "read", "--dir", "Notes/2026-12/n1,Notes/2026-12/n2", "--note-id", "n3"}},
		{name: "空 --folder-id", args: []string{"note", "read", "--folder-id", ""}},
	}
	for _, tc := range usageCases {
		t.Run(tc.name, func(t *testing.T) {
			code, _, errOut := runBaseCLI(t, m, dataDir, tc.args...)
			if code != ExitUsage {
				t.Fatalf("args=%v => code=%d, want %d (err=%q)", tc.args, code, ExitUsage, errOut)
			}
		})
	}
	if len(m.calls) != 0 {
		t.Fatalf("conflicts must fail before RPC, calls=%#v", m.calls)
	}

	// 权限 / 后端错误快速失败（退出码 1）。
	mDenied := newMockServer(t, nil)
	mDenied.failures["hypercortex.favorites.tryLoad"] = map[string]any{"message": "访问密钥无权访问"}
	deniedDir := setupPortableData(t, mDenied.srv.URL)
	code, _, errOut := runBaseCLI(t, mDenied, deniedDir, "note", "read", "--folder-id", "f1")
	if code != ExitGeneral || !strings.Contains(errOut, "访问密钥无权访问") {
		t.Fatalf("permission error => code=%d err=%q", code, errOut)
	}
}

// TestNoteSearchUnfiledAndSortCLI 验证 `hyp note search` 的 --unfiled 与 --sort CLI 契约。
func TestNoteSearchUnfiledAndSortCLI(t *testing.T) {
	m := newMockServer(t, map[string][]any{
		"hypercortex.search.query": {map[string]any{
			"kinds":            []any{map[string]any{"kind": "markdown", "label": "文本"}},
			"appliedFaceKinds": []any{},
			"appliedUnfiled":   true,
			"appliedSort":      "updated-asc",
			"total":            2,
			"items": []any{
				map[string]any{"noteId": "n1", "title": "旧孤儿", "dir": "Notes/2026-12/n1", "updatedAtMs": 1000},
				map[string]any{"noteId": "n2", "title": "新孤儿", "dir": "Notes/2026-12/n2", "updatedAtMs": 2000},
			},
		}},
	})
	dataDir := setupPortableData(t, m.srv.URL)

	// 冲突与非法参数在发 RPC 前退出码 2。
	code, _, errOut := runBaseCLI(t, m, dataDir, "note", "search", "--unfiled", "--folder-id", "f1")
	if code != ExitUsage || !strings.Contains(errOut, "code=INVALID_ARGUMENT") {
		t.Fatalf("unfiled+folder-id => code=%d err=%q", code, errOut)
	}
	code, _, errOut = runBaseCLI(t, m, dataDir, "note", "search", "--sort", "unknown")
	if code != ExitUsage || !strings.Contains(errOut, "code=INVALID_ARGUMENT") {
		t.Fatalf("invalid sort => code=%d err=%q", code, errOut)
	}
	if len(m.calls) != 0 {
		t.Fatalf("validation must fail before RPC, calls=%#v", m.calls)
	}

	// 正向 --unfiled --sort updated-asc --json。
	code, out, errOut := runBaseCLI(t, m, dataDir, "note", "search", "--unfiled", "--sort", "updated-asc", "--limit", "5", "--json")
	if code != 0 || errOut != "" {
		t.Fatalf("search unfiled+sort => code=%d out=%q err=%q", code, out, errOut)
	}
	parsed := decodeJSONOutput(t, out)
	data := parsed["data"].(map[string]any)
	if data["unfiled"] != true || data["sort"] != "updated-asc" || data["total"] != float64(2) {
		t.Fatalf("data = %#v", data)
	}
	meta := parsed["metadata"].(map[string]any)
	if meta["unfiled"] != true || meta["sort"] != "updated-asc" {
		t.Fatalf("metadata = %#v", meta)
	}
	if m.lastCall().Params["unfiled"] != true || m.lastCall().Params["sort"] != "updated-asc" {
		t.Fatalf("rpc params = %#v", m.lastCall().Params)
	}
}

// TestHelpDocumentsNewErgonomicsFlags 验证帮助文档与 hyp exec 自省清单同步覆盖全部新能力。
func TestHelpDocumentsNewErgonomicsFlags(t *testing.T) {
	_, readHelp, errOut := runCLI([]string{"note", "read", "--help"}, "")
	if errOut != "" {
		t.Fatalf("note read help err=%q", errOut)
	}
	for _, fragment := range []string{"noteId", "--folder-id", "--recursive", "批量"} {
		if !strings.Contains(readHelp, fragment) {
			t.Fatalf("note read help missing %q: %q", fragment, readHelp)
		}
	}

	_, searchHelp, errOut := runCLI([]string{"note", "search", "--help"}, "")
	if errOut != "" {
		t.Fatalf("note search help err=%q", errOut)
	}
	for _, fragment := range []string{"--unfiled", "--sort", "updated", "updated-asc"} {
		if !strings.Contains(searchHelp, fragment) {
			t.Fatalf("note search help missing %q: %q", fragment, searchHelp)
		}
	}

	code, execHelp, errOut := runCLI([]string{"exec", hypcore.ActionReadNotes, "--help"}, "")
	if code != 0 || errOut != "" {
		t.Fatalf("exec read_notes help => code=%d err=%q", code, errOut)
	}
	for _, fragment := range []string{"read_notes", "targets", "folderId", "recursive"} {
		if !strings.Contains(execHelp, fragment) {
			t.Fatalf("exec read_notes help missing %q: %q", fragment, execHelp)
		}
	}
}
