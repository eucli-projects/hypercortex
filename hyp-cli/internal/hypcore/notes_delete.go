package hypcore

import (
	"context"
	"encoding/json"
	"fmt"
	"sort"
	"strings"
)

// noteDeleteResult 是后端 hypercortex.notes.delete 的结构化返回视图。
type noteDeleteResult struct {
	NoteID         string   `json:"noteId"`
	Dir            string   `json:"dir"`
	Title          string   `json:"title"`
	Version        float64  `json:"version"`
	TrashDir       string   `json:"trashDir"`
	RemovedFavRefs int      `json:"removedFavRefs"`
	RemovedFolders []string `json:"removedFolders"`
}

// runDeleteNote 安全软删除笔记入回收站（复用后端唯一权威 hypercortex.notes.delete）：
//   - 支持 noteId 或 dir 双寻址；
//   - dryRun=true 只读预演，返回目标摘要与受影响收藏夹计数，零写入副作用；
//   - 实际删除必须显式传入 confirm=true（--yes / --confirm），否则发 RPC 前报 CONFIRMATION_REQUIRED；
//   - 支持 expectedVersion 乐观锁防误删。
func runDeleteNote(ctx context.Context, input ExecutionInput) ExecutionOutput {
	dir, noteID, expectedVersion, dryRun, confirm, err := parseDeleteNoteArgs(input)
	if err != nil {
		repoID, _ := stringArg(input, "repo", false)
		return failure("parse delete_note request", err, ActionDeleteNote, repoID, nil)
	}
	if !dryRun && !confirm {
		repoID, _ := stringArg(input, "repo", false)
		meta := deleteNoteTargetMeta(dir, noteID)
		return failure("delete note", coded(codeConfirmationRequired,
			"删除笔记会将整篇笔记移入回收站并清理其在收藏夹中的引用：请加 --yes（或 --confirm / confirm: true）显式确认，或先加 --dry-run（dryRun: true）预演确认目标"),
			ActionDeleteNote, repoID, meta)
	}
	s, err := openSession(input, ActionDeleteNote)
	if err != nil {
		return failure("open hyp session", err, ActionDeleteNote, "", nil)
	}
	if dryRun {
		return s.previewDeleteNote(ctx, dir, noteID, expectedVersion)
	}
	return s.commitDeleteNote(ctx, dir, noteID, expectedVersion)
}

func parseDeleteNoteArgs(input ExecutionInput) (dir string, noteID string, expectedVersion float64, dryRun bool, confirm bool, err error) {
	if dir, err = stringArg(input, "dir", false); err != nil {
		return
	}
	if noteID, err = stringArg(input, "noteId", false); err != nil {
		return
	}
	if dir == "" && noteID == "" {
		err = coded(CodeMissingRequiredArgument, "需要提供 \"dir\" 或 \"noteId\" 之一来定位要删除的笔记")
		return
	}
	if expectedVersion, err = expectedVersionArg(input); err != nil {
		return
	}
	if dryRun, err = boolArg(input, "dryRun"); err != nil {
		return
	}
	if confirm, err = boolArg(input, "confirm"); err != nil {
		return
	}
	return
}

func deleteNoteTargetMeta(dir string, noteID string) map[string]any {
	meta := map[string]any{}
	if dir != "" {
		meta["dir"] = dir
	}
	if noteID != "" {
		meta["noteId"] = noteID
	}
	return meta
}

// previewDeleteNote 只读预演删除：解析目标、核验乐观锁并统计受影响的收藏夹引用，绝不发起任何写 RPC。
func (s session) previewDeleteNote(ctx context.Context, dir string, noteID string, expectedVersion float64) ExecutionOutput {
	resolvedDir := dir
	if resolvedDir == "" {
		var err error
		resolvedDir, err = s.resolveDirByNoteID(ctx, noteID)
		if err != nil {
			return s.fail("delete note dry-run", err, deleteNoteTargetMeta(dir, noteID))
		}
	}
	manifest, err := s.loadManifest(ctx, resolvedDir)
	if err != nil {
		return s.fail("delete note dry-run", err, map[string]any{"dir": resolvedDir})
	}
	if noteID != "" && manifest.ID != "" && manifest.ID != noteID {
		return s.fail("delete note dry-run",
			coded(codeInvalidArgument, "笔记目录归属不匹配：%s 属于笔记 %s，提交的 noteId 是 %s", resolvedDir, manifest.ID, noteID),
			map[string]any{"dir": resolvedDir, "noteId": noteID})
	}
	if expectedVersion > 0 && expectedVersion != manifest.UpdatedAtMs {
		return s.fail("delete note dry-run",
			coded(CodeVersionConflict, "笔记版本不匹配：期望版本 %.0f，当前版本 %.0f；笔记已被其他修改更新，请重新读取后再操作", expectedVersion, manifest.UpdatedAtMs),
			map[string]any{"dir": resolvedDir, "noteId": manifest.ID})
	}
	favDoc, err := s.loadFavoritesDoc(ctx)
	if err != nil {
		return s.fail("delete note dry-run", err, map[string]any{"dir": resolvedDir, "noteId": manifest.ID})
	}
	favRefCount, favFolderIDs := countFavoriteNoteRefs(favDoc, manifest.ID)
	faceIDs := orderedFaceIDs(*manifest)

	facts := []resultFact{
		textFact("noteId", manifest.ID),
		textFact("dir", resolvedDir),
		textFact("dryRun", "true"),
		intFact("faces", len(faceIDs)),
		intFact("favoriteRefs", favRefCount),
	}
	data := map[string]any{
		"dryRun":            true,
		"noteId":            manifest.ID,
		"dir":               resolvedDir,
		"title":             manifest.Title,
		"description":       manifest.Description,
		"tags":              nonNilStrings(manifest.Tags),
		"version":           int64(manifest.UpdatedAtMs),
		"updatedAtMs":       int64(manifest.UpdatedAtMs),
		"faceCount":         len(faceIDs),
		"faceIds":           faceIDs,
		"favoriteRefCount":  favRefCount,
		"favoriteFolderIds": favFolderIDs,
	}
	metadata := map[string]any{
		"noteId":            manifest.ID,
		"dir":               resolvedDir,
		"dryRun":            true,
		"version":           int64(manifest.UpdatedAtMs),
		"faceCount":         len(faceIDs),
		"favoriteRefCount":  favRefCount,
		"favoriteFolderIds": favFolderIDs,
		"data":              data,
	}
	return s.succeed(ActionDeleteNote, renderDeleteNotePreview(*manifest, resolvedDir, faceIDs, favRefCount, favFolderIDs), facts, metadata)
}

// commitDeleteNote 调用后端唯一权威 hypercortex.notes.delete 将笔记安全移入回收站。
func (s session) commitDeleteNote(ctx context.Context, dir string, noteID string, expectedVersion float64) ExecutionOutput {
	params := map[string]any{}
	setString(params, "packageDir", dir)
	setString(params, "noteId", noteID)
	setNumber(params, "expectedVersion", expectedVersion)

	raw, err := s.client.call(ctx, "hypercortex.notes.delete", params)
	if err != nil {
		return s.fail("delete note", err, deleteNoteTargetMeta(dir, noteID))
	}
	var result noteDeleteResult
	if err := json.Unmarshal(raw, &result); err != nil {
		return s.fail("decode delete note result", err, deleteNoteTargetMeta(dir, noteID))
	}
	result.RemovedFolders = nonNilStrings(result.RemovedFolders)
	facts := []resultFact{
		textFact("noteId", result.NoteID),
		textFact("dir", result.Dir),
		textFact("trashDir", result.TrashDir),
		intFact("removedFavRefs", result.RemovedFavRefs),
	}
	data := map[string]any{
		"dryRun":         false,
		"noteId":         result.NoteID,
		"dir":            result.Dir,
		"title":          result.Title,
		"version":        int64(result.Version),
		"updatedAtMs":    int64(result.Version),
		"trashDir":       result.TrashDir,
		"removedFavRefs": result.RemovedFavRefs,
		"removedFolders": result.RemovedFolders,
	}
	metadata := map[string]any{
		"noteId":         result.NoteID,
		"dir":            result.Dir,
		"dryRun":         false,
		"version":        int64(result.Version),
		"trashDir":       result.TrashDir,
		"removedFavRefs": result.RemovedFavRefs,
		"removedFolders": result.RemovedFolders,
		"data":           data,
	}
	return s.succeed(ActionDeleteNote, renderDeleteNoteResult(result), facts, metadata)
}

func countFavoriteNoteRefs(doc favoritesDoc, noteID string) (int, []string) {
	folders := make([]string, 0)
	count := 0
	for folderID, refs := range doc.RefsByFolderID {
		matched := false
		for _, ref := range refs {
			if strings.TrimSpace(ref.Kind) == "note" && strings.TrimSpace(ref.TargetID) == noteID {
				count++
				matched = true
			}
		}
		if matched {
			folders = append(folders, folderID)
		}
	}
	sort.Strings(folders)
	return count, folders
}

func renderDeleteNotePreview(manifest noteManifest, dir string, faceIDs []string, favRefCount int, favFolderIDs []string) string {
	var builder strings.Builder
	builder.WriteString("## 删除笔记预演（未执行实际删除）\n\n")
	fmt.Fprintf(&builder, "- noteId：%s\n", manifest.ID)
	fmt.Fprintf(&builder, "- dir：%s\n", dir)
	fmt.Fprintf(&builder, "- 标题：%s\n", firstNonEmpty(manifest.Title, "未命名"))
	fmt.Fprintf(&builder, "- 版本（updatedAtMs）：%d\n", int64(manifest.UpdatedAtMs))
	fmt.Fprintf(&builder, "- 包含面：%d 个", len(faceIDs))
	if len(faceIDs) > 0 {
		fmt.Fprintf(&builder, "（%s）", strings.Join(faceIDs, "、"))
	}
	builder.WriteString("\n")
	fmt.Fprintf(&builder, "- 收藏夹引用：%d 处", favRefCount)
	if len(favFolderIDs) > 0 {
		fmt.Fprintf(&builder, "（收藏夹：%s）", strings.Join(favFolderIDs, "、"))
	}
	builder.WriteString("\n")
	builder.WriteString("- 预计操作：安全软删除移入回收站（未执行实际删除；确认后请去掉 --dry-run 并加 --yes / --confirm）\n")
	return builder.String()
}

func renderDeleteNoteResult(result noteDeleteResult) string {
	var builder strings.Builder
	builder.WriteString("## 删除笔记（已移入回收站）\n\n")
	fmt.Fprintf(&builder, "- noteId：%s\n", result.NoteID)
	fmt.Fprintf(&builder, "- 原位置：%s\n", result.Dir)
	if title := strings.TrimSpace(result.Title); title != "" {
		fmt.Fprintf(&builder, "- 标题：%s\n", title)
	}
	if result.Version > 0 {
		fmt.Fprintf(&builder, "- 版本（updatedAtMs）：%d\n", int64(result.Version))
	}
	if result.TrashDir != "" {
		fmt.Fprintf(&builder, "- 回收站位置：%s\n", result.TrashDir)
	}
	fmt.Fprintf(&builder, "- 清理收藏夹引用：%d 处", result.RemovedFavRefs)
	if len(result.RemovedFolders) > 0 {
		fmt.Fprintf(&builder, "（收藏夹：%s）", strings.Join(result.RemovedFolders, "、"))
	}
	builder.WriteString("\n")
	builder.WriteString("- 救援：可在 HyperCortex 界面回收站中恢复，原收藏夹引用会随本体一并还原\n")
	return builder.String()
}
