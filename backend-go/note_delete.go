package main

import (
	"encoding/json"
	"path/filepath"
	"sort"
	"strings"
)

// deleteNote 是删除笔记的唯一权威服务端入口（默认安全软删除入回收站）：
//   - 统一支持 packageDir 与 noteId 双寻址；
//   - 执行乐观锁版本校验（expectedVersion 不匹配时快速失败且零副作用）；
//   - 收集并打包该笔记在收藏夹中的全部引用随本体进入回收站，复用 moveNoteToTrash
//     同步清理笔记索引、引用索引与搜索索引，随后再清理收藏夹文档中的失效引用，
//     保证回收站恢复时可原样还原笔记本体与所有收藏夹归属。
func (svc *service) deleteNote(scope string, packageDir string, noteID string, expectedVersion *float64) (any, error) {
	if err := repoScopeOrError(scope); err != nil {
		return nil, err
	}
	dir, err := svc.resolveNotePackageDir(scope, packageDir, noteID)
	if err != nil {
		return nil, err
	}
	manifest, err := svc.loadNoteManifest(scope, dir)
	if err != nil {
		return nil, err
	}
	if trimmedID := strings.TrimSpace(noteID); trimmedID != "" && manifest.ID != trimmedID {
		return nil, coded(codeInvalidArgument, "笔记目录归属不匹配：%s 属于笔记 %s，提交的 noteId 是 %s", dir, manifest.ID, trimmedID)
	}
	if err := checkVersionConflict(noteVersionScope, expectedVersion, manifest.UpdatedAtMs); err != nil {
		return nil, err
	}

	favDoc, _, err := svc.tryLoadFavorites(scope)
	if err != nil {
		return nil, err
	}
	var refs []favoriteItemRef
	var removedFolders []string
	if favDoc.Version == 1 {
		refs, removedFolders = collectFavoriteNoteRefsForDelete(favDoc, manifest.ID)
	}

	cleanDir := filepath.ToSlash(dir)
	meta := noteMeta{
		ID:          manifest.ID,
		Title:       manifest.Title,
		Description: manifest.Description,
		Tags:        manifest.Tags,
		Dir:         cleanDir,
		CreatedAtMs: manifest.CreatedAtMs,
		UpdatedAtMs: manifest.UpdatedAtMs,
		Icon:        manifest.Icon,
	}
	metaRaw, err := json.Marshal(meta)
	if err != nil {
		return nil, err
	}
	var refsRaw json.RawMessage
	if len(refs) > 0 {
		refsRaw, err = json.Marshal(refs)
		if err != nil {
			return nil, err
		}
	}

	moved, err := svc.moveNoteToTrash(scope, metaRaw, refsRaw)
	if err != nil {
		return nil, err
	}
	trashDir := ""
	if record, ok := moved.(map[string]string); ok {
		trashDir = record["trashDir"]
	}

	if len(refs) > 0 {
		removeFavoriteNoteRefs(&favDoc, manifest.ID, removedFolders, nowMs())
		if _, err := svc.saveFavoritesDoc(scope, favDoc); err != nil {
			return nil, err
		}
	}
	if removedFolders == nil {
		removedFolders = []string{}
	}
	return map[string]any{
		"noteId":         manifest.ID,
		"dir":            cleanDir,
		"title":          manifest.Title,
		"version":        manifest.UpdatedAtMs,
		"trashDir":       trashDir,
		"removedFavRefs": len(refs),
		"removedFolders": removedFolders,
	}, nil
}

// collectFavoriteNoteRefsForDelete 收集整棵收藏夹文档中指向指定笔记的全部引用及其所在收藏夹 ID（升序去重）。
func collectFavoriteNoteRefsForDelete(doc favoritesDoc, noteID string) ([]favoriteItemRef, []string) {
	folderIDs := make([]string, 0, len(doc.RefsByFolderID))
	for folderID := range doc.RefsByFolderID {
		folderIDs = append(folderIDs, folderID)
	}
	sort.Strings(folderIDs)

	refs := make([]favoriteItemRef, 0)
	affected := make([]string, 0)
	for _, folderID := range folderIDs {
		matched := false
		for _, ref := range doc.RefsByFolderID[folderID] {
			if strings.TrimSpace(ref.Kind) == "note" && strings.TrimSpace(ref.TargetID) == noteID {
				refs = append(refs, ref)
				matched = true
			}
		}
		if matched {
			affected = append(affected, folderID)
		}
	}
	return refs, affected
}

// removeFavoriteNoteRefs 从受影响的收藏夹中摘除指向该笔记的引用并更新对应收藏夹时间戳。
func removeFavoriteNoteRefs(doc *favoritesDoc, noteID string, affectedFolders []string, now float64) {
	for _, folderID := range affectedFolders {
		existing := doc.RefsByFolderID[folderID]
		next := make([]favoriteItemRef, 0, len(existing))
		for _, ref := range existing {
			if strings.TrimSpace(ref.Kind) == "note" && strings.TrimSpace(ref.TargetID) == noteID {
				continue
			}
			next = append(next, ref)
		}
		doc.RefsByFolderID[folderID] = next
		touchFavoriteFolder(doc, folderID, now)
	}
}
