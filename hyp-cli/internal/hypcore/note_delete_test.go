package hypcore

import (
	"strings"
	"testing"
)

func TestExecuteDeleteNoteRequiresConfirmUnlessDryRun(t *testing.T) {
	f := newFixture(t, nil)
	f.setRepos(twoReposJSON(f.server.URL))

	// 未传 confirm 且非 dryRun：发 RPC 前快速失败报 CONFIRMATION_REQUIRED。
	res := execute(t, f.input(map[string]any{
		"action": ActionDeleteNote,
		"noteId": "20261206182720610",
	}))
	requireFailure(t, res, "回收站")
	if res.Metadata["code"] != CodeConfirmationRequired {
		t.Fatalf("metadata = %#v, want code %s", res.Metadata, CodeConfirmationRequired)
	}
	if len(f.callList()) != 0 {
		t.Fatalf("must fail before any RPC, calls=%#v", f.callList())
	}

	// 非法 expectedVersion（<=0）同样在发 RPC 前快速失败。
	resBadVer := execute(t, f.input(map[string]any{
		"action":          ActionDeleteNote,
		"noteId":          "20261206182720610",
		"expectedVersion": 0,
		"confirm":         true,
	}))
	requireFailure(t, resBadVer, "expectedVersion")
	if resBadVer.Metadata["code"] != CodeInvalidArgument {
		t.Fatalf("metadata = %#v", resBadVer.Metadata)
	}
	if len(f.callList()) != 0 {
		t.Fatalf("invalid expectedVersion must fail before RPC, calls=%#v", f.callList())
	}
}

func TestExecuteDeleteNoteDryRunIsReadOnlyAndChecksVersion(t *testing.T) {
	manifest := map[string]any{
		"schemaVersion": 2, "id": "20261206182720610", "title": "待删除文档",
		"description": "简介", "tags": []any{"草稿"}, "updatedAtMs": 2000,
		"faceOrder": []any{"text", "html"},
		"faces": map[string]any{
			"text": map[string]any{"id": "text", "kind": "markdown", "title": "文本", "file": "text.md"},
			"html": map[string]any{"id": "html", "kind": "html", "title": "网页", "file": "html.html"},
		},
	}
	favDoc := map[string]any{
		"version": 1, "rootFolderId": "root",
		"folders": map[string]any{
			"root": map[string]any{"id": "root", "title": "根目录"},
			"f1":   map[string]any{"id": "f1", "title": "归档"},
		},
		"refsByFolderId": map[string]any{
			"root": []any{map[string]any{"id": "r1", "folderId": "root", "kind": "note", "targetId": "20261206182720610"}},
			"f1":   []any{map[string]any{"id": "r2", "folderId": "f1", "kind": "note", "targetId": "20261206182720610"}},
		},
	}

	// 1. 按 noteId 预演（无需 confirm）：只走只读接口，返回完整目标摘要与收藏夹受影响数。
	f := newFixture(t, map[string][]any{
		"hypercortex.search.query": {map[string]any{
			"total": 1,
			"items": []any{map[string]any{"noteId": "20261206182720610", "dir": "Notes/2026-12/20261206182720610"}},
		}},
		"hypercortex.notes.loadManifest": {manifest},
		"hypercortex.favorites.tryLoad":  {favDoc},
	})
	f.setRepos(twoReposJSON(f.server.URL))

	res := execute(t, f.input(map[string]any{
		"action":          ActionDeleteNote,
		"noteId":          "20261206182720610",
		"expectedVersion": 2000,
		"dryRun":          true,
	}))
	requireSuccess(t, res)
	for _, call := range f.callList() {
		if call.Method == "hypercortex.notes.delete" || call.Method == "hypercortex.trash.moveNote" {
			t.Fatalf("dryRun must not perform write RPC, calls=%#v", f.callList())
		}
	}
	for _, fragment := range []string{"预演", "20261206182720610", "待删除文档", "dryRun=true", "未执行实际删除"} {
		if !strings.Contains(res.Content, fragment) {
			t.Fatalf("dryRun content missing %q: %q", fragment, res.Content)
		}
	}
	data := res.Metadata["data"].(map[string]any)
	if data["dryRun"] != true || data["favoriteRefCount"] != 2 || data["faceCount"] != 2 || data["version"] != int64(2000) {
		t.Fatalf("dryRun data = %#v", data)
	}

	// 2. dryRun 传入不匹配的 expectedVersion 同样快速报 VERSION_CONFLICT。
	fConflict := newFixture(t, map[string][]any{
		"hypercortex.notes.loadManifest": {manifest},
	})
	fConflict.setRepos(twoReposJSON(fConflict.server.URL))
	conflictRes := execute(t, fConflict.input(map[string]any{
		"action":          ActionDeleteNote,
		"dir":             "Notes/2026-12/20261206182720610",
		"expectedVersion": 1999,
		"dryRun":          true,
	}))
	requireFailure(t, conflictRes, "版本不匹配")
	if conflictRes.Metadata["code"] != CodeVersionConflict {
		t.Fatalf("dryRun version conflict metadata = %#v", conflictRes.Metadata)
	}
}

func TestExecuteDeleteNoteCommitsSoftDeleteAndSurfacesErrors(t *testing.T) {
	// 1. 传 noteId + confirm + expectedVersion：直接调用权威后端接口 hypercortex.notes.delete。
	f := newFixture(t, map[string][]any{
		"hypercortex.notes.delete": {map[string]any{
			"noteId":         "20261206182720610",
			"dir":            "Notes/2026-12/20261206182720610",
			"title":          "待删除文档",
			"version":        2000,
			"trashDir":       "Trash/2026-12/20261206182720610",
			"removedFavRefs": 1,
			"removedFolders": []any{"f1"},
		}},
	})
	f.setRepos(twoReposJSON(f.server.URL))

	res := execute(t, f.input(map[string]any{
		"action":          ActionDeleteNote,
		"noteId":          "20261206182720610",
		"expectedVersion": 2000,
		"confirm":         true,
	}))
	requireSuccess(t, res)
	calls := f.callList()
	if len(calls) != 1 || calls[0].Method != "hypercortex.notes.delete" {
		t.Fatalf("calls = %#v", calls)
	}
	if calls[0].Params["noteId"] != "20261206182720610" || calls[0].Params["expectedVersion"] != float64(2000) {
		t.Fatalf("params = %#v", calls[0].Params)
	}
	for _, fragment := range []string{"移入回收站", "20261206182720610", "Trash/2026-12/20261206182720610", "恢复"} {
		if !strings.Contains(res.Content, fragment) {
			t.Fatalf("content missing %q: %q", fragment, res.Content)
		}
	}
	data := res.Metadata["data"].(map[string]any)
	if data["trashDir"] != "Trash/2026-12/20261206182720610" || data["removedFavRefs"] != 1 || data["dryRun"] != false {
		t.Fatalf("data = %#v", data)
	}

	// 2. 后端报 NOTE_NOT_FOUND 与 VERSION_CONFLICT 如实透传错误码。
	for _, tc := range []struct {
		code string
		msg  string
	}{
		{code: CodeNoteNotFound, msg: "笔记不存在：ghost"},
		{code: CodeVersionConflict, msg: "笔记版本不匹配"},
	} {
		errFix := newFixture(t, nil)
		errFix.failures["hypercortex.notes.delete"] = tc.msg
		errFix.failureCodes["hypercortex.notes.delete"] = tc.code
		errFix.setRepos(twoReposJSON(errFix.server.URL))
		errRes := execute(t, errFix.input(map[string]any{
			"action":  ActionDeleteNote,
			"noteId":  "ghost",
			"confirm": true,
		}))
		requireFailure(t, errRes, tc.msg)
		if errRes.Metadata["code"] != tc.code {
			t.Fatalf("code = %#v, want %s", errRes.Metadata["code"], tc.code)
		}
	}
}
