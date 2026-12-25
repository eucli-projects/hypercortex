package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

// TestLoadManifestAndFaceByNoteID 验证 backend-go 原生支持通过 noteId（无 packageDir）
// 读取笔记清单、试读清单与面文档，并保持不存在与路径穿越的快速失败语义。
func TestLoadManifestAndFaceByNoteID(t *testing.T) {
	svc := newTestService(t)
	if err := svc.ensureRoots(); err != nil {
		t.Fatalf("ensureRoots failed: %v", err)
	}
	scope := testRepoID(t, svc)
	noteID := "20261206182720610"
	created, err := svc.saveNoteFaces(scope, mustJSONRaw(t, map[string]any{
		"id":    noteID,
		"title": "按 ID 读取测试",
		"faces": []map[string]any{{"faceId": "text", "kind": "markdown", "content": "你好世界\n第二行"}},
	}), nil)
	if err != nil {
		t.Fatalf("saveNoteFaces failed: %v", err)
	}
	dir := created.(map[string]any)["meta"].(noteMeta).Dir
	key, err := svc.createExternalAccessKey(scope, "测试密钥")
	if err != nil {
		t.Fatalf("createExternalAccessKey failed: %v", err)
	}
	port, err := svc.accessServer.listen(0)
	if err != nil {
		t.Fatalf("listen failed: %v", err)
	}

	// 1. loadManifest 仅传 noteId 成功返回清单。
	resp := postAccessRPC(t, port, key.Keys[0].Key, fmt.Sprintf(`{"method":"hypercortex.notes.loadManifest","params":{"noteId":%q}}`, noteID))
	ok, message, code, result := decodeAccessEnvelope(t, resp)
	if resp.statusCode != http.StatusOK || !ok {
		t.Fatalf("loadManifest by noteId failed: status=%d code=%q msg=%q", resp.statusCode, code, message)
	}
	var manifest noteManifest
	if err := json.Unmarshal(result, &manifest); err != nil {
		t.Fatalf("decode manifest: %v", err)
	}
	if manifest.ID != noteID || manifest.Title != "按 ID 读取测试" {
		t.Fatalf("manifest = %#v", manifest)
	}

	// 2. loadFace 仅传 noteId + faceId 成功返回面正文与真实 packageDir。
	resp = postAccessRPC(t, port, key.Keys[0].Key, fmt.Sprintf(`{"method":"hypercortex.notes.loadFace","params":{"noteId":%q,"faceId":"text"}}`, noteID))
	ok, message, code, result = decodeAccessEnvelope(t, resp)
	if !ok {
		t.Fatalf("loadFace by noteId failed: code=%q msg=%q", code, message)
	}
	var faceDoc noteFaceDoc
	if err := json.Unmarshal(result, &faceDoc); err != nil {
		t.Fatalf("decode faceDoc: %v", err)
	}
	if faceDoc.NoteID != noteID || faceDoc.PackageDir != dir || faceDoc.Content != "你好世界\n第二行" {
		t.Fatalf("faceDoc = %#v (want dir %q)", faceDoc, dir)
	}

	// 3. tryReadManifest 传存在与不存在的 noteId：存在返清单，不存在返 null（不报错）。
	resp = postAccessRPC(t, port, key.Keys[0].Key, fmt.Sprintf(`{"method":"hypercortex.notes.tryReadManifest","params":{"noteId":%q}}`, noteID))
	ok, message, code, result = decodeAccessEnvelope(t, resp)
	if !ok || string(result) == "null" {
		t.Fatalf("tryReadManifest existing noteId failed: ok=%v code=%q msg=%q result=%s", ok, code, message, string(result))
	}
	resp = postAccessRPC(t, port, key.Keys[0].Key, `{"method":"hypercortex.notes.tryReadManifest","params":{"noteId":"20990101000000000"}}`)
	ok, message, code, result = decodeAccessEnvelope(t, resp)
	if !ok || (len(result) != 0 && string(result) != "null") {
		t.Fatalf("tryReadManifest missing noteId should return empty/null: ok=%v code=%q msg=%q result=%s", ok, code, message, string(result))
	}

	// 4. loadManifest / loadFace 传不存在的 noteId 报 NOTE_NOT_FOUND。
	for _, method := range []string{"hypercortex.notes.loadManifest", "hypercortex.notes.loadFace"} {
		resp = postAccessRPC(t, port, key.Keys[0].Key, fmt.Sprintf(`{"method":%q,"params":{"noteId":"20990101000000000","faceId":"text"}}`, method))
		ok, message, code, _ = decodeAccessEnvelope(t, resp)
		if ok || code != codeNoteNotFound {
			t.Fatalf("%s missing noteId => ok=%v code=%q msg=%q, want %s", method, ok, code, message, codeNoteNotFound)
		}
	}

	// 5. 非法 noteId（含路径分隔符或 ..）快速失败，不得路径穿越。
	for _, badID := range []string{"../secret", "Notes/2026-12/x", `a\b`} {
		resp = postAccessRPC(t, port, key.Keys[0].Key, fmt.Sprintf(`{"method":"hypercortex.notes.loadManifest","params":{"noteId":%q}}`, badID))
		ok, message, code, _ = decodeAccessEnvelope(t, resp)
		if ok || code != codeInvalidArgument {
			t.Fatalf("bad noteId %q => ok=%v code=%q msg=%q, want %s", badID, ok, code, message, codeInvalidArgument)
		}
	}

	// 6. 同时传 packageDir 与 noteId 时以 packageDir 为准（向后兼容既有契约）。
	resp = postAccessRPC(t, port, key.Keys[0].Key, fmt.Sprintf(`{"method":"hypercortex.notes.loadManifest","params":{"packageDir":%q,"noteId":"ignored-id"}}`, dir))
	ok, message, code, _ = decodeAccessEnvelope(t, resp)
	if !ok {
		t.Fatalf("packageDir precedence failed: code=%q msg=%q", code, message)
	}
}

// TestSearchQueryUnfiledFilter 验证未归夹（孤儿）笔记筛选：
// 排除根目录与任意子收藏夹中的笔记，支持与关键词/时间/分页组合，并与 folderId 互斥。
func TestSearchQueryUnfiledFilter(t *testing.T) {
	svc := newTestService(t)
	if err := svc.ensureRoots(); err != nil {
		t.Fatal(err)
	}
	scope := testRepoID(t, svc)
	idx := noteSearchIndex{Version: noteSearchIndexVersion, Notes: map[string]noteSearchEntry{
		"note-in-root":   {Title: "根夹笔记", Dir: "Notes/2026-12/note-in-root", UpdatedAtMs: 4000},
		"note-in-sub":    {Title: "子夹笔记", Dir: "Notes/2026-12/note-in-sub", UpdatedAtMs: 3000},
		"note-orphan-1":  {Title: "孤儿新", Dir: "Notes/2026-12/note-orphan-1", UpdatedAtMs: 5000},
		"note-orphan-2":  {Title: "孤儿旧", Dir: "Notes/2026-12/note-orphan-2", UpdatedAtMs: 1000},
		"note-orphan-3":  {Title: "孤儿中", Dir: "Notes/2026-12/note-orphan-3", UpdatedAtMs: 2000},
	}}
	if err := svc.saveNoteSearchIndex(scope, idx); err != nil {
		t.Fatal(err)
	}

	// 尚未初始化收藏夹时：全部 5 篇笔记都属于未归夹。
	allUnfiled, err := svc.queryNoteSearch(noteSearchQuery{Scope: scope, Unfiled: true})
	if err != nil {
		t.Fatalf("unfiled without favorites doc failed: %v", err)
	}
	if !allUnfiled.AppliedUnfiled || allUnfiled.Total != 5 || len(allUnfiled.Items) != 5 {
		t.Fatalf("allUnfiled = total:%d len:%d applied:%v", allUnfiled.Total, len(allUnfiled.Items), allUnfiled.AppliedUnfiled)
	}

	// 写入收藏夹：root 收藏 note-in-root，sub 收藏 note-in-sub。
	doc := favoritesDoc{
		Version:      1,
		RootFolderID: "root",
		Folders: map[string]favoriteFolder{
			"root": {ID: "root", Title: "根目录"},
			"sub":  {ID: "sub", Title: "子夹"},
		},
		RefsByFolderID: map[string][]favoriteItemRef{
			"root": {
				{ID: "r1", FolderID: "root", Kind: "note", TargetID: "note-in-root"},
				{ID: "r2", FolderID: "root", Kind: "folder", TargetID: "sub"},
				{ID: "r3", FolderID: "root", Kind: "asset", TargetID: "asset-1.png"},
			},
			"sub": {
				{ID: "r4", FolderID: "sub", Kind: "note", TargetID: "note-in-sub"},
			},
		},
	}
	if _, err := svc.saveFavoritesDoc(scope, doc); err != nil {
		t.Fatal(err)
	}

	// 未归夹筛选：只剩 3 篇孤儿笔记，默认按更新时间倒序排列。
	res, err := svc.queryNoteSearch(noteSearchQuery{Scope: scope, Unfiled: true})
	if err != nil {
		t.Fatalf("unfiled failed: %v", err)
	}
	if !res.AppliedUnfiled || res.Total != 3 {
		t.Fatalf("res = total:%d applied:%v", res.Total, res.AppliedUnfiled)
	}
	gotIDs := searchHitIDs(res.Items)
	wantIDs := []string{"note-orphan-1", "note-orphan-3", "note-orphan-2"}
	if !reflect.DeepEqual(gotIDs, wantIDs) {
		t.Fatalf("unfiled ids = %v, want %v", gotIDs, wantIDs)
	}

	// 未归夹 + 关键词 + 分页。
	paged, err := svc.queryNoteSearch(noteSearchQuery{Scope: scope, Query: "孤儿", Unfiled: true, Limit: 2, Offset: 1})
	if err != nil {
		t.Fatalf("paged unfiled failed: %v", err)
	}
	if paged.Total != 3 || !reflect.DeepEqual(searchHitIDs(paged.Items), []string{"note-orphan-3", "note-orphan-2"}) {
		t.Fatalf("paged = total:%d ids:%v", paged.Total, searchHitIDs(paged.Items))
	}

	// unfiled 与 folderId 互斥：快速失败报 INVALID_ARGUMENT。
	_, err = svc.queryNoteSearch(noteSearchQuery{Scope: scope, Unfiled: true, FolderID: "sub"})
	if err == nil || errorCodeOf(err) != codeInvalidArgument {
		t.Fatalf("unfiled + folderId must fail with %s, got err=%v code=%q", codeInvalidArgument, err, errorCodeOf(err))
	}
}

// TestSearchQuerySortModes 验证排序参数：updated / updated-desc / updated-asc / relevance，
// 包含带关键词覆盖相关性排序、时间戳相同时按 noteId 稳定排序、分页一致与非法排序快速失败。
func TestSearchQuerySortModes(t *testing.T) {
	svc := newTestService(t)
	if err := svc.ensureRoots(); err != nil {
		t.Fatal(err)
	}
	scope := testRepoID(t, svc)
	// n-title 命中标题（高相关性分），但更新时间最旧；
	// n-body-new 只命中正文（低相关性分），但更新时间最新；
	// n-body-tie 与 n-body-tie2 时间戳相同，验证稳定 tie-break。
	idx := noteSearchIndex{Version: noteSearchIndexVersion, Notes: map[string]noteSearchEntry{
		"n-title": {
			Title: "目标词", UpdatedAtMs: 1000,
			Faces: []noteSearchFaceEntry{{FaceID: "text", Kind: "markdown", Title: "文本", Text: "其他"}},
		},
		"n-body-new": {
			Title: "普通标题", UpdatedAtMs: 5000,
			Faces: []noteSearchFaceEntry{{FaceID: "text", Kind: "markdown", Title: "文本", Text: "这里有 目标词"}},
		},
		"n-body-tie-b": {
			Title: "普通标题B", UpdatedAtMs: 3000,
			Faces: []noteSearchFaceEntry{{FaceID: "text", Kind: "markdown", Title: "文本", Text: "这里有 目标词"}},
		},
		"n-body-tie-a": {
			Title: "普通标题A", UpdatedAtMs: 3000,
			Faces: []noteSearchFaceEntry{{FaceID: "text", Kind: "markdown", Title: "文本", Text: "这里有 目标词"}},
		},
	}}
	if err := svc.saveNoteSearchIndex(scope, idx); err != nil {
		t.Fatal(err)
	}

	// 1. 默认 / relevance：标题命中（12 分）排在正文命中（8 分）前面。
	for _, sortArg := range []string{"", "relevance"} {
		res, err := svc.queryNoteSearch(noteSearchQuery{Scope: scope, Query: "目标词", Sort: sortArg})
		if err != nil {
			t.Fatalf("sort=%q failed: %v", sortArg, err)
		}
		want := []string{"n-title", "n-body-new", "n-body-tie-a", "n-body-tie-b"}
		if got := searchHitIDs(res.Items); !reflect.DeepEqual(got, want) {
			t.Fatalf("sort=%q ids = %v, want %v", sortArg, got, want)
		}
		if sortArg != "" && res.AppliedSort != "relevance" {
			t.Fatalf("appliedSort = %q, want relevance", res.AppliedSort)
		}
	}

	// 2. updated 与 updated-desc（同义归一为 updated）：覆盖相关性分，严格按更新时间倒序。
	for _, sortArg := range []string{"updated", "updated-desc"} {
		res, err := svc.queryNoteSearch(noteSearchQuery{Scope: scope, Query: "目标词", Sort: sortArg})
		if err != nil {
			t.Fatalf("sort=%q failed: %v", sortArg, err)
		}
		want := []string{"n-body-new", "n-body-tie-a", "n-body-tie-b", "n-title"}
		if got := searchHitIDs(res.Items); !reflect.DeepEqual(got, want) {
			t.Fatalf("sort=%q ids = %v, want %v", sortArg, got, want)
		}
		if res.AppliedSort != "updated" {
			t.Fatalf("sort=%q appliedSort = %q, want updated", sortArg, res.AppliedSort)
		}
	}

	// 3. updated-asc：按更新时间正序（最旧在前），时间戳相同时按 noteId 升序。
	asc, err := svc.queryNoteSearch(noteSearchQuery{Scope: scope, Query: "目标词", Sort: "updated-asc"})
	if err != nil {
		t.Fatalf("sort=updated-asc failed: %v", err)
	}
	wantAsc := []string{"n-title", "n-body-tie-a", "n-body-tie-b", "n-body-new"}
	if got := searchHitIDs(asc.Items); !reflect.DeepEqual(got, wantAsc) {
		t.Fatalf("updated-asc ids = %v, want %v", got, wantAsc)
	}
	if asc.AppliedSort != "updated-asc" {
		t.Fatalf("appliedSort = %q, want updated-asc", asc.AppliedSort)
	}

	// 4. 无关键词列表模式 + updated-asc + 分页。
	listAsc, err := svc.queryNoteSearch(noteSearchQuery{Scope: scope, Sort: "updated-asc", Limit: 2, Offset: 1})
	if err != nil {
		t.Fatalf("list updated-asc failed: %v", err)
	}
	if listAsc.Total != 4 || !reflect.DeepEqual(searchHitIDs(listAsc.Items), []string{"n-body-tie-a", "n-body-tie-b"}) {
		t.Fatalf("listAsc = total:%d ids:%v", listAsc.Total, searchHitIDs(listAsc.Items))
	}

	// 5. 非法排序方式快速失败报 INVALID_ARGUMENT。
	_, err = svc.queryNoteSearch(noteSearchQuery{Scope: scope, Sort: "created-desc"})
	if err == nil || errorCodeOf(err) != codeInvalidArgument {
		t.Fatalf("invalid sort must fail with %s, got err=%v code=%q", codeInvalidArgument, err, errorCodeOf(err))
	}
	for _, fragment := range []string{"created-desc", "updated", "updated-asc"} {
		if !strings.Contains(err.Error(), fragment) {
			t.Fatalf("invalid sort error missing %q: %v", fragment, err)
		}
	}
}

// TestAccessServerSearchUnfiledAndSortRPC 验证通过外部 HTTP /rpc 透传 unfiled 与 sort，
// 返回 appliedUnfiled / appliedSort 且冲突与非法参数透传 INVALID_ARGUMENT 错误码。
func TestAccessServerSearchUnfiledAndSortRPC(t *testing.T) {
	svc := newTestService(t)
	if err := svc.ensureRoots(); err != nil {
		t.Fatalf("ensureRoots failed: %v", err)
	}
	scope := testRepoID(t, svc)
	idx := noteSearchIndex{Version: noteSearchIndexVersion, Notes: map[string]noteSearchEntry{
		"n1": {Title: "已归夹", Dir: filepath.ToSlash(filepath.Join(notesDir, "2026-12", "n1")), UpdatedAtMs: 1000},
		"n2": {Title: "未归夹旧", Dir: filepath.ToSlash(filepath.Join(notesDir, "2026-12", "n2")), UpdatedAtMs: 2000},
		"n3": {Title: "未归夹新", Dir: filepath.ToSlash(filepath.Join(notesDir, "2026-12", "n3")), UpdatedAtMs: 3000},
	}}
	if err := svc.saveNoteSearchIndex(scope, idx); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.saveFavoritesDoc(scope, favoritesDoc{
		Version:      1,
		RootFolderID: "root",
		Folders:      map[string]favoriteFolder{"root": {ID: "root", Title: "根目录"}},
		RefsByFolderID: map[string][]favoriteItemRef{
			"root": {{ID: "r1", FolderID: "root", Kind: "note", TargetID: "n1"}},
		},
	}); err != nil {
		t.Fatal(err)
	}
	key, err := svc.createExternalAccessKey(scope, "测试密钥")
	if err != nil {
		t.Fatal(err)
	}
	port, err := svc.accessServer.listen(0)
	if err != nil {
		t.Fatal(err)
	}

	resp := postAccessRPC(t, port, key.Keys[0].Key, `{"method":"hypercortex.search.query","params":{"unfiled":true,"sort":"updated-asc"}}`)
	ok, message, code, raw := decodeAccessEnvelope(t, resp)
	if !ok {
		t.Fatalf("rpc unfiled+sort failed: code=%q msg=%q", code, message)
	}
	var parsed noteSearchResult
	if err := json.Unmarshal(raw, &parsed); err != nil {
		t.Fatalf("decode search result: %v", err)
	}
	if !parsed.AppliedUnfiled || parsed.AppliedSort != "updated-asc" || parsed.Total != 2 {
		t.Fatalf("parsed = %#v", parsed)
	}
	if got := searchHitIDs(parsed.Items); !reflect.DeepEqual(got, []string{"n2", "n3"}) {
		t.Fatalf("ids = %v, want [n2 n3]", got)
	}

	// 参数冲突透传 INVALID_ARGUMENT。
	resp = postAccessRPC(t, port, key.Keys[0].Key, `{"method":"hypercortex.search.query","params":{"unfiled":true,"folderId":"root"}}`)
	ok, _, code, _ = decodeAccessEnvelope(t, resp)
	if ok || code != codeInvalidArgument {
		t.Fatalf("conflict => ok=%v code=%q, want %s", ok, code, codeInvalidArgument)
	}
	// 非法 sort 透传 INVALID_ARGUMENT。
	resp = postAccessRPC(t, port, key.Keys[0].Key, `{"method":"hypercortex.search.query","params":{"sort":"invalid"}}`)
	ok, _, code, _ = decodeAccessEnvelope(t, resp)
	if ok || code != codeInvalidArgument {
		t.Fatalf("invalid sort => ok=%v code=%q, want %s", ok, code, codeInvalidArgument)
	}
}

func searchHitIDs(items []noteSearchHit) []string {
	out := make([]string, 0, len(items))
	for _, item := range items {
		out = append(out, item.NoteID)
	}
	return out
}
