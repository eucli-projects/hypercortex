package hypcore

import (
	"context"
	"encoding/json"
	"fmt"
	"sort"
	"strings"
)

// searchDefaultPageLimit 与后端 searchDefaultLimit 保持一致：未显式指定 limit 时的默认页宽。
const searchDefaultPageLimit = 100

// NormalizeNoteSearchSort 规范化笔记搜索的排序方式；非法值快速失败并列出可选值。
//   - ""            ：缺省（有关键词按相关性，无关键词按更新时间倒序）
//   - "relevance"   ：按相关性排序
//   - "updated"     ：按更新时间倒序（最新在前），同时接受 "updated-desc" 并归一为 "updated"
//   - "updated-asc" ：按更新时间正序（最早在前）
func NormalizeNoteSearchSort(raw string) (string, error) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "":
		return "", nil
	case "relevance":
		return "relevance", nil
	case "updated", "updated-desc":
		return "updated", nil
	case "updated-asc":
		return "updated-asc", nil
	default:
		return "", coded(codeInvalidArgument, "未知的排序方式：%q（可选值：relevance、updated、updated-desc、updated-asc）", strings.TrimSpace(raw))
	}
}

// noteSearchOptions 汇总一次 search_notes 请求的全部校验后参数。
type noteSearchOptions struct {
	query       string
	fields      []string
	faceKinds   []string
	folderID    string
	unfiled     bool
	sortMode    string
	updatedFrom float64
	updatedTo   float64
	limit       int
	offset      int
}

func parseSearchNotesOptions(input ExecutionInput) (noteSearchOptions, error) {
	opts := noteSearchOptions{}
	var err error
	if opts.query, err = stringArg(input, "query", false); err != nil {
		return opts, err
	}
	if opts.fields, err = stringListArg(input, "fields"); err != nil {
		return opts, err
	}
	if opts.faceKinds, err = stringListArg(input, "faceKinds"); err != nil {
		return opts, err
	}
	if opts.folderID, err = stringArg(input, "folderId", false); err != nil {
		return opts, err
	}
	if opts.unfiled, err = boolArg(input, "unfiled"); err != nil {
		return opts, err
	}
	if opts.unfiled && opts.folderID != "" {
		return opts, coded(codeInvalidArgument, "参数 \"unfiled\" 与 \"folderId\" 不能同时使用")
	}
	rawSort, err := stringArg(input, "sort", false)
	if err != nil {
		return opts, err
	}
	if opts.sortMode, err = NormalizeNoteSearchSort(rawSort); err != nil {
		return opts, err
	}
	if opts.updatedFrom, err = numberArg(input, "updatedFromMs"); err != nil {
		return opts, err
	}
	if opts.updatedTo, err = numberArg(input, "updatedToMs"); err != nil {
		return opts, err
	}
	if opts.limit, err = intArg(input, "limit"); err != nil {
		return opts, err
	}
	if _, provided := argumentValue(input, "limit"); provided && opts.limit <= 0 {
		return opts, coded(codeInvalidArgument, "argument \"limit\" must be a positive integer")
	}
	if opts.offset, err = intArg(input, "offset"); err != nil {
		return opts, err
	}
	if _, provided := argumentValue(input, "offset"); provided && opts.offset < 0 {
		return opts, coded(codeInvalidArgument, "argument \"offset\" must be zero or a positive integer")
	}
	return opts, nil
}

// buildSearchQueryParams 构造发往 hypercortex.search.query 的 RPC 参数。
func buildSearchQueryParams(opts noteSearchOptions, includeNewFlags bool) map[string]any {
	params := map[string]any{}
	setString(params, "query", opts.query)
	setStringList(params, "fields", opts.fields)
	setStringList(params, "faceKinds", opts.faceKinds)
	setString(params, "folderId", opts.folderID)
	setNumber(params, "updatedFromMs", opts.updatedFrom)
	setNumber(params, "updatedToMs", opts.updatedTo)
	setInt(params, "limit", opts.limit)
	setInt(params, "offset", opts.offset)
	if includeNewFlags {
		if opts.unfiled {
			params["unfiled"] = true
		}
		setString(params, "sort", opts.sortMode)
	}
	return params
}

// needsSearchCompat 判断服务端是否未原生执行本次请求的 unfiled 或 sort 条件：
// 新版后端会显式回显 appliedUnfiled / appliedSort；旧版运行中服务端会忽略新参数，
// 此时由 CLI 走标准只读 RPC 完成精确筛选与排序，绝不返回未过滤或错序的假结果。
func needsSearchCompat(opts noteSearchOptions, result noteSearchResult) bool {
	if opts.unfiled && !result.AppliedUnfiled {
		return true
	}
	switch opts.sortMode {
	case "updated-asc":
		return result.AppliedSort != "updated-asc"
	case "updated":
		// 无关键词时旧版服务端本身就按更新时间倒序；只有带关键词时才需要覆盖相关性排序。
		return strings.TrimSpace(opts.query) != "" && result.AppliedSort != "updated"
	default:
		return false
	}
}

// resolveSearchNotesCompat 在面对尚未升级的旧版服务端时，通过标准只读 RPC
// 完成与新版后端完全一致的未归夹过滤、排序与分页，任一步失败均快速报错。
func (s session) resolveSearchNotesCompat(ctx context.Context, opts noteSearchOptions, first noteSearchResult) (noteSearchResult, error) {
	allHits, err := s.fetchAllSearchHits(ctx, opts, first)
	if err != nil {
		return noteSearchResult{}, err
	}
	if opts.unfiled {
		doc, err := s.loadFavoritesDoc(ctx)
		if err != nil {
			return noteSearchResult{}, err
		}
		filed := collectAllFavoriteNoteIDs(doc)
		filtered := make([]noteSearchHit, 0, len(allHits))
		for _, hit := range allHits {
			if !filed[hit.NoteID] {
				filtered = append(filtered, hit)
			}
		}
		allHits = filtered
	}
	sortSearchHitsClient(allHits, opts.sortMode)

	out := first
	out.AppliedUnfiled = opts.unfiled
	out.AppliedSort = opts.sortMode
	out.Total = len(allHits)
	limit := opts.limit
	if limit <= 0 {
		limit = searchDefaultPageLimit
	}
	out.Items = sliceSearchHits(allHits, limit, opts.offset)
	return out, nil
}

// fetchAllSearchHits 拉取基础过滤条件下的全部搜索命中；若首次调用已从 offset=0 拿到全集则直接复用。
func (s session) fetchAllSearchHits(ctx context.Context, opts noteSearchOptions, first noteSearchResult) ([]noteSearchHit, error) {
	if opts.offset == 0 && len(first.Items) >= first.Total {
		copied := make([]noteSearchHit, len(first.Items))
		copy(copied, first.Items)
		return copied, nil
	}
	const pageSize = 500
	base := opts
	base.limit = pageSize
	base.offset = 0
	all := make([]noteSearchHit, 0, max(first.Total, len(first.Items)))
	for {
		params := buildSearchQueryParams(base, false)
		raw, err := s.client.call(ctx, "hypercortex.search.query", params)
		if err != nil {
			return nil, err
		}
		var page noteSearchResult
		if err := json.Unmarshal(raw, &page); err != nil {
			return nil, fmt.Errorf("解析搜索结果失败：%w", err)
		}
		all = append(all, page.Items...)
		base.offset += len(page.Items)
		if len(page.Items) == 0 || base.offset >= page.Total {
			break
		}
	}
	return all, nil
}

func sortSearchHitsClient(hits []noteSearchHit, sortMode string) {
	switch sortMode {
	case "updated":
		sort.SliceStable(hits, func(i, j int) bool {
			if hits[i].UpdatedAtMs != hits[j].UpdatedAtMs {
				return hits[i].UpdatedAtMs > hits[j].UpdatedAtMs
			}
			return hits[i].NoteID < hits[j].NoteID
		})
	case "updated-asc":
		sort.SliceStable(hits, func(i, j int) bool {
			if hits[i].UpdatedAtMs != hits[j].UpdatedAtMs {
				return hits[i].UpdatedAtMs < hits[j].UpdatedAtMs
			}
			return hits[i].NoteID < hits[j].NoteID
		})
	}
}

func sliceSearchHits(hits []noteSearchHit, limit int, offset int) []noteSearchHit {
	if offset >= len(hits) {
		return []noteSearchHit{}
	}
	page := hits[offset:]
	if len(page) > limit {
		page = page[:limit]
	}
	return page
}

// loadFavoritesDoc 读取收藏夹文档；未初始化时返回零值 favoritesDoc，RPC 或解析失败立即报错。
func (s session) loadFavoritesDoc(ctx context.Context) (favoritesDoc, error) {
	raw, err := s.client.call(ctx, "hypercortex.favorites.tryLoad", map[string]any{})
	if err != nil {
		return favoritesDoc{}, err
	}
	var doc favoritesDoc
	if len(raw) == 0 || string(raw) == "null" {
		return doc, nil
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return favoritesDoc{}, fmt.Errorf("解析收藏夹文档失败：%w", err)
	}
	return doc, nil
}

// collectAllFavoriteNoteIDs 收集收藏夹文档中已归入任意收藏夹（含根目录与子收藏夹）的全部笔记 ID。
func collectAllFavoriteNoteIDs(doc favoritesDoc) map[string]bool {
	out := map[string]bool{}
	for _, refs := range doc.RefsByFolderID {
		for _, ref := range refs {
			if strings.TrimSpace(ref.Kind) != "note" {
				continue
			}
			if target := strings.TrimSpace(ref.TargetID); target != "" {
				out[target] = true
			}
		}
	}
	return out
}
