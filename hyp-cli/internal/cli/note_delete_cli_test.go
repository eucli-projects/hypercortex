package cli

import (
	"strings"
	"testing"

	"hyp-cli/internal/hypcore"
)

func TestNoteDeleteCLIGuardrailsDryRunAndSoftDelete(t *testing.T) {
	manifest := map[string]any{
		"schemaVersion": 2, "id": "20261206182720610", "title": "旧草稿", "updatedAtMs": 2000,
		"faceOrder": []any{"text"},
		"faces":     map[string]any{"text": map[string]any{"id": "text", "kind": "markdown", "title": "文本", "file": "text.md"}},
	}
	deletePayload := map[string]any{
		"noteId":         "20261206182720610",
		"dir":            "Notes/2026-12/20261206182720610",
		"title":          "旧草稿",
		"version":        2000,
		"trashDir":       "Trash/2026-12/20261206182720610",
		"removedFavRefs": 1,
		"removedFolders": []any{"root"},
	}

	// 1. 缺少 --yes/--confirm（且非 --dry-run）：退出码 2 + CONFIRMATION_REQUIRED，零 RPC。
	mGuard := newMockServer(t, nil)
	guardDir := setupPortableData(t, mGuard.srv.URL)
	code, _, errOut := runBaseCLI(t, mGuard, guardDir, "note", "delete", "20261206182720610")
	if code != ExitUsage || !strings.Contains(errOut, "code=CONFIRMATION_REQUIRED") {
		t.Fatalf("missing confirm => code=%d err=%q", code, errOut)
	}
	if len(mGuard.calls) != 0 {
		t.Fatalf("guardrail must fail before RPC, calls=%#v", mGuard.calls)
	}

	// 2. --dry-run 传纯数字 noteId：只读预演，退出码 0，支持 --json。
	mDry := newMockServer(t, map[string][]any{
		"hypercortex.search.query": {map[string]any{
			"total": 1,
			"items": []any{map[string]any{"noteId": "20261206182720610", "dir": "Notes/2026-12/20261206182720610"}},
		}},
		"hypercortex.notes.loadManifest": {manifest},
		"hypercortex.favorites.tryLoad": {map[string]any{
			"version": 1, "rootFolderId": "root",
			"folders":        map[string]any{"root": map[string]any{"id": "root", "title": "根"}},
			"refsByFolderId": map[string]any{"root": []any{map[string]any{"id": "r1", "folderId": "root", "kind": "note", "targetId": "20261206182720610"}}},
		}},
	})
	dryDir := setupPortableData(t, mDry.srv.URL)
	code, out, errOut := runBaseCLI(t, mDry, dryDir, "note", "delete", "20261206182720610", "--dry-run", "--json")
	if code != 0 || errOut != "" {
		t.Fatalf("dry-run => code=%d out=%q err=%q", code, out, errOut)
	}
	parsed := decodeJSONOutput(t, out)
	data := parsed["data"].(map[string]any)
	if data["dryRun"] != true || data["noteId"] != "20261206182720610" || data["favoriteRefCount"] != float64(1) {
		t.Fatalf("dry-run data = %#v", data)
	}

	// 3. 传纯数字 noteId + --yes：直接软删除入回收站（也测试别名 rm 与完整 dir + --confirm）。
	mDel := newMockServer(t, map[string][]any{
		"hypercortex.notes.delete": {deletePayload, deletePayload},
	})
	delDir := setupPortableData(t, mDel.srv.URL)
	code, out, errOut = runBaseCLI(t, mDel, delDir, "note", "delete", "20261206182720610", "--yes")
	if code != 0 || errOut != "" || !strings.Contains(out, "Trash/2026-12/20261206182720610") {
		t.Fatalf("delete by numeric noteId => code=%d out=%q err=%q", code, out, errOut)
	}
	if mDel.calls[0].Params["noteId"] != "20261206182720610" {
		t.Fatalf("params = %#v", mDel.calls[0].Params)
	}

	code, out, errOut = runBaseCLI(t, mDel, delDir, "note", "rm", "Notes/2026-12/20261206182720610", "--confirm", "--expected-version", "2000", "--json")
	if code != 0 || errOut != "" {
		t.Fatalf("rm by dir => code=%d out=%q err=%q", code, out, errOut)
	}
	if mDel.calls[1].Params["packageDir"] != "Notes/2026-12/20261206182720610" || mDel.calls[1].Params["expectedVersion"] != float64(2000) {
		t.Fatalf("params = %#v", mDel.calls[1].Params)
	}
	parsedDel := decodeJSONOutput(t, out)
	if parsedDel["data"].(map[string]any)["trashDir"] != "Trash/2026-12/20261206182720610" {
		t.Fatalf("delete json data = %#v", parsedDel["data"])
	}
}

func TestNoteDeleteCLIConflictsAndExitCodes(t *testing.T) {
	m := newMockServer(t, nil)
	dataDir := setupPortableData(t, m.srv.URL)

	for _, args := range [][]string{
		{"note", "delete"},
		{"note", "delete", "n1", "n2", "--yes"},
		{"note", "delete", "n1", "--dir", "Notes/2026-12/n1", "--yes"},
		{"note", "delete", "n1", "--note-id", "n1", "--yes"},
		{"note", "delete", "n1", "--expected-version", "0", "--yes"},
	} {
		code, _, errOut := runBaseCLI(t, m, dataDir, args...)
		if code != ExitUsage {
			t.Fatalf("args=%v => code=%d, want %d (err=%q)", args, code, ExitUsage, errOut)
		}
	}
	if len(m.calls) != 0 {
		t.Fatalf("conflicts must fail before RPC, calls=%#v", m.calls)
	}

	// VERSION_CONFLICT -> exit 6；NOTE_NOT_FOUND -> exit 5。
	mConflict := newMockServer(t, nil)
	mConflict.failures["hypercortex.notes.delete"] = map[string]any{"message": "笔记版本不匹配", "code": "VERSION_CONFLICT"}
	cDir := setupPortableData(t, mConflict.srv.URL)
	code, _, errOut := runBaseCLI(t, mConflict, cDir, "note", "delete", "n1", "--expected-version", "1", "--yes")
	if code != ExitConflict || !strings.Contains(errOut, "code=VERSION_CONFLICT") {
		t.Fatalf("conflict => code=%d err=%q", code, errOut)
	}

	mMissing := newMockServer(t, nil)
	mMissing.failures["hypercortex.notes.delete"] = map[string]any{"message": "笔记不存在", "code": "NOTE_NOT_FOUND"}
	msDir := setupPortableData(t, mMissing.srv.URL)
	code, _, errOut = runBaseCLI(t, mMissing, msDir, "note", "delete", "ghost", "--yes")
	if code != ExitNotFound || !strings.Contains(errOut, "code=NOTE_NOT_FOUND") {
		t.Fatalf("missing => code=%d err=%q", code, errOut)
	}
}

func TestNoteDeleteHelpAndExecCatalog(t *testing.T) {
	for _, args := range [][]string{{"--help"}, {"help", "note"}, {"note", "delete", "--help"}} {
		code, out, errOut := runCLI(args, "")
		if code != 0 || errOut != "" || !strings.Contains(out, "delete") {
			t.Fatalf("args=%v => code=%d err=%q out=%q", args, code, errOut, out)
		}
	}
	_, delHelp, _ := runCLI([]string{"note", "delete", "--help"}, "")
	for _, fragment := range []string{"--dry-run", "--expected-version", "--yes", "--confirm", "回收站"} {
		if !strings.Contains(delHelp, fragment) {
			t.Fatalf("note delete help missing %q: %q", fragment, delHelp)
		}
	}
	code, execHelp, errOut := runCLI([]string{"exec", hypcore.ActionDeleteNote, "--help"}, "")
	if code != 0 || errOut != "" {
		t.Fatalf("exec delete_note help => code=%d err=%q", code, errOut)
	}
	for _, fragment := range []string{"delete_note", "dryRun", "confirm", "expectedVersion"} {
		if !strings.Contains(execHelp, fragment) {
			t.Fatalf("exec delete_note help missing %q: %q", fragment, execHelp)
		}
	}
}
