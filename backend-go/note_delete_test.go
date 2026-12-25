package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"testing"
)

// TestDeleteNoteMovesToTrashCleansIndexesAndPacksFavoritesRefs 验证后端唯一权威删笔记入口：
//   - 支持 noteId 与 packageDir 双寻址；
//   - 默认安全软删除进回收站（复用 moveNoteToTrash）；
//   - 同步清理笔记索引、搜索索引、引用索引与收藏夹引用；
//   - 收藏夹引用随本体打包进回收站，恢复后原样复活。
func TestDeleteNoteMovesToTrashCleansIndexesAndPacksFavoritesRefs(t *testing.T) {
	svc := newTestService(t)
	if err := svc.ensureRoots(); err != nil {
		t.Fatal(err)
	}
	scope := testRepoID(t, svc)

	noteID := "20261206182720610"
	created, err := svc.saveNoteFaces(scope, mustJSONRaw(t, map[string]any{
		"id":    noteID,
		"title": "待软删笔记",
		"faces": []map[string]any{{"faceId": "text", "kind": "markdown", "content": "含独特关键词XYZ与[[note_id=other]]"}},
	}), nil)
	if err != nil {
		t.Fatalf("create note failed: %v", err)
	}
	meta := created.(map[string]any)["meta"].(noteMeta)
	manifest := created.(map[string]any)["manifest"].(noteManifest)

	folderA := createFolderForTest(t, svc, scope, "夹 A")
	folderB := createFolderForTest(t, svc, scope, "夹 B")
	if _, err := svc.addFavoriteItem(scope, folderA, "note", noteID, nil); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.addFavoriteItem(scope, folderB, "note", noteID, nil); err != nil {
		t.Fatal(err)
	}

	// 1. 乐观锁版本不匹配：必须快速失败报 VERSION_CONFLICT，且零副作用。
	wrongVersion := manifest.UpdatedAtMs - 1
	if _, err := svc.deleteNote(scope, "", noteID, &wrongVersion); err == nil || errorCodeOf(err) != codeVersionConflict {
		t.Fatalf("wrong version => err=%v code=%q, want %s", err, errorCodeOf(err), codeVersionConflict)
	}
	if _, err := svc.loadNoteManifest(scope, meta.Dir); err != nil {
		t.Fatalf("note should remain intact after version conflict: %v", err)
	}

	// 2. 乐观锁版本匹配 + 仅传 noteId 软删入回收站。
	exactVersion := manifest.UpdatedAtMs
	rawRes, err := svc.deleteNote(scope, "", noteID, &exactVersion)
	if err != nil {
		t.Fatalf("deleteNote by noteId failed: %v", err)
	}
	res := rawRes.(map[string]any)
	if res["noteId"] != noteID || res["dir"] != meta.Dir || res["title"] != "待软删笔记" {
		t.Fatalf("delete result = %#v", res)
	}
	trashDir, _ := res["trashDir"].(string)
	if !strings.HasPrefix(trashDir, trashDirPrefix()) {
		t.Fatalf("trashDir = %q", trashDir)
	}
	if res["removedFavRefs"] != 2 {
		t.Fatalf("removedFavRefs = %#v, want 2", res["removedFavRefs"])
	}
	removedFolders, _ := res["removedFolders"].([]string)
	wantFolders := []string{folderA, folderB}
	if folderA > folderB {
		wantFolders = []string{folderB, folderA}
	}
	if !reflect.DeepEqual(removedFolders, wantFolders) {
		t.Fatalf("removedFolders = %v, want %v", removedFolders, wantFolders)
	}

	// 3. 核验索引、搜索索引、引用索引与收藏夹全部清理一致。
	idx, err := svc.loadNoteIndex(scope)
	if err != nil {
		t.Fatal(err)
	}
	if _, still := idx.Notes[noteID]; still {
		t.Fatalf("deleted note still in note index")
	}
	searchRes, err := svc.queryNoteSearch(noteSearchQuery{Scope: scope, Query: "独特关键词XYZ"})
	if err != nil {
		t.Fatal(err)
	}
	if len(searchRes.Items) != 0 {
		t.Fatalf("deleted note still in search index: %#v", searchRes.Items)
	}
	refIdx, err := svc.loadRefIndex(scope)
	if err != nil {
		t.Fatal(err)
	}
	if _, still := refIdx[noteID]; still {
		t.Fatalf("deleted note still in ref index")
	}
	favDoc, _, err := svc.tryLoadFavorites(scope)
	if err != nil {
		t.Fatal(err)
	}
	if len(favDoc.RefsByFolderID[folderA]) != 0 || len(favDoc.RefsByFolderID[folderB]) != 0 {
		t.Fatalf("favorite refs not cleaned: A=%#v B=%#v", favDoc.RefsByFolderID[folderA], favDoc.RefsByFolderID[folderB])
	}

	// 4. 回收站中可见，且恢复后笔记与两个收藏夹的引用全部复活。
	trashed := findTrashItem(t, svc, scope, "note", noteID)
	restoredRaw, err := svc.restoreTrashItem(scope, mustJSONRaw(t, trashed))
	if err != nil {
		t.Fatalf("restore from trash failed: %v", err)
	}
	restoredFavs := restoredRaw.(map[string]any)["favorites"].(favoritesDoc)
	if len(restoredFavs.RefsByFolderID[folderA]) != 1 || len(restoredFavs.RefsByFolderID[folderB]) != 1 {
		t.Fatalf("restored favorites missing refs: A=%#v B=%#v", restoredFavs.RefsByFolderID[folderA], restoredFavs.RefsByFolderID[folderB])
	}
}

func trashDirPrefix() string {
	return trashDir + "/"
}

// TestDeleteNoteByPackageDirAndErrors 验证 packageDir 寻址、归属冲突、不存在与非法 ID 报错。
func TestDeleteNoteByPackageDirAndErrors(t *testing.T) {
	svc := newTestService(t)
	if err := svc.ensureRoots(); err != nil {
		t.Fatal(err)
	}
	scope := testRepoID(t, svc)

	created, err := svc.createNote(scope, mustJSONRaw(t, map[string]any{"title": "按目录删除"}))
	if err != nil {
		t.Fatal(err)
	}
	meta := created.(map[string]any)["meta"].(noteMeta)

	// packageDir 与 noteId 归属不匹配：快速失败。
	if _, err := svc.deleteNote(scope, meta.Dir, "other-id", nil); err == nil || errorCodeOf(err) != codeInvalidArgument {
		t.Fatalf("mismatched dir+noteId => err=%v code=%q, want %s", err, errorCodeOf(err), codeInvalidArgument)
	}

	// 非法 noteId 路径穿越：快速失败。
	if _, err := svc.deleteNote(scope, "", "../escape", nil); err == nil || errorCodeOf(err) != codeInvalidArgument {
		t.Fatalf("bad noteId => err=%v code=%q, want %s", err, errorCodeOf(err), codeInvalidArgument)
	}

	// 不存在的笔记：NOTE_NOT_FOUND。
	if _, err := svc.deleteNote(scope, "", "20990101000000000", nil); err == nil || errorCodeOf(err) != codeNoteNotFound {
		t.Fatalf("missing noteId => err=%v code=%q, want %s", err, errorCodeOf(err), codeNoteNotFound)
	}

	// 按 packageDir 正常删除未归夹笔记（无收藏夹文件时同样成功且 removedFavRefs=0）。
	rawRes, err := svc.deleteNote(scope, meta.Dir, "", nil)
	if err != nil {
		t.Fatalf("delete by packageDir failed: %v", err)
	}
	res := rawRes.(map[string]any)
	if res["noteId"] != meta.ID || res["removedFavRefs"] != 0 {
		t.Fatalf("delete result = %#v", res)
	}
}

// TestAccessServerDeleteNoteRPCAndChangeEvent 验证外部 HTTP /rpc 调用 hypercortex.notes.delete，
// 包含变更事件发布与错误码透传。
func TestAccessServerDeleteNoteRPCAndChangeEvent(t *testing.T) {
	svc := newTestService(t)
	if err := svc.ensureRoots(); err != nil {
		t.Fatal(err)
	}
	scope := testRepoID(t, svc)
	created, err := svc.saveNoteFaces(scope, mustJSONRaw(t, map[string]any{
		"id":    "20261206182720611",
		"title": "RPC 删除测试",
		"faces": []map[string]any{{"faceId": "text", "kind": "markdown", "content": "正文"}},
	}), nil)
	if err != nil {
		t.Fatal(err)
	}
	manifest := created.(map[string]any)["manifest"].(noteManifest)
	key, err := svc.createExternalAccessKey(scope, "测试密钥")
	if err != nil {
		t.Fatal(err)
	}
	port, err := svc.accessServer.listen(0)
	if err != nil {
		t.Fatal(err)
	}

	// 版本冲突经 HTTP /rpc 透传 VERSION_CONFLICT。
	resp := postAccessRPC(t, port, key.Keys[0].Key, `{"method":"hypercortex.notes.delete","params":{"noteId":"20261206182720611","expectedVersion":1}}`)
	ok, _, code, _ := decodeAccessEnvelope(t, resp)
	if resp.statusCode != http.StatusOK || ok || code != codeVersionConflict {
		t.Fatalf("conflict => status=%d ok=%v code=%q", resp.statusCode, ok, code)
	}

	beforeRev := svc.changes.revision(scope)
	resp = postAccessRPC(t, port, key.Keys[0].Key, fmt.Sprintf(`{"method":"hypercortex.notes.delete","params":{"noteId":"20261206182720611","expectedVersion":%.0f}}`, manifest.UpdatedAtMs))
	ok, msg, code, raw := decodeAccessEnvelope(t, resp)
	if !ok {
		t.Fatalf("delete rpc failed: code=%q msg=%q", code, msg)
	}
	var payload map[string]any
	if err := json.Unmarshal(raw, &payload); err != nil {
		t.Fatalf("decode delete result: %v", err)
	}
	if payload["noteId"] != "20261206182720611" || !strings.HasPrefix(asString(payload["trashDir"]), "Trash/") {
		t.Fatalf("payload = %#v", payload)
	}
	if svc.changes.revision(scope) <= beforeRev {
		t.Fatalf("expected change revision bump after delete")
	}
	if got := changeKindsForMethod("hypercortex.notes.delete"); !reflect.DeepEqual(got, []string{changeKindNotes, changeKindFavorites, changeKindTrash}) {
		t.Fatalf("changeKindsForMethod(hypercortex.notes.delete) = %v", got)
	}
}
