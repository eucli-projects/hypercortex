package hypcore

import (
	"context"
	"fmt"
	"strings"
)

// NoteTarget 表示一个笔记寻址目标：根据是否包含路径分隔符无歧义区分为目录（Dir）或笔记 ID（NoteID）。
// HyperCortex 笔记目录恒为 `Notes/<YYYY-MM>/<id>`（必含 `/`），而合法 noteId 严禁包含 `/` 或 `\`，
// 二者在词法上严格不相交。
type NoteTarget struct {
	Dir    string
	NoteID string
	Raw    string
}

// ParseNoteTarget 解析单个笔记寻址目标：含 `/` 或 `\` 归类为目录（并统一为正斜杠），
// 其余非空串归类为 noteId；空串快速失败。
func ParseNoteTarget(raw string) (NoteTarget, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return NoteTarget{}, coded(codeInvalidArgument, "笔记目标不能为空")
	}
	if strings.ContainsAny(trimmed, "/\\") {
		return NoteTarget{Dir: strings.ReplaceAll(trimmed, "\\", "/"), Raw: trimmed}, nil
	}
	return NoteTarget{NoteID: trimmed, Raw: trimmed}, nil
}

// batchReadNoteItem 是批量读取结果中单篇笔记的结构化视图，字段口径与 read_note 完全一致。
type batchReadNoteItem struct {
	NoteID      string           `json:"noteId"`
	Dir         string           `json:"dir"`
	Title       string           `json:"title"`
	Description string           `json:"description"`
	Tags        []string         `json:"tags"`
	Version     int64            `json:"version"`
	UpdatedAtMs int64            `json:"updatedAtMs"`
	TotalLines  int              `json:"totalLines"`
	Faces       []faceWindowInfo `json:"faces"`
	RawContent  string           `json:"rawContent"`
	Content     string           `json:"content"`
}

// readNotesRequest 是一次批量读取的校验后入参（targets 与 folderId 互斥）。
type readNotesRequest struct {
	targets   []NoteTarget
	folderID  string
	recursive bool
}

// batchReadTruncationHint 是批量读取正文被 --max-output-chars 截断时的可行动提示。
const batchReadTruncationHint = "\n（输出已截断：可调大 --max-output-chars，或拆分批次 / 取消 --recursive 缩小范围）\n"

// parseReadNotesRequest 解析并校验 read_notes 动作参数，冲突与缺失均在发 RPC 前快速失败。
func parseReadNotesRequest(input ExecutionInput) (readNotesRequest, error) {
	req := readNotesRequest{}
	rawTargets, err := stringListArg(input, "targets")
	if err != nil {
		return req, err
	}
	_, hasTargets := argumentValue(input, "targets")
	folderID, err := stringArg(input, "folderId", false)
	if err != nil {
		return req, err
	}
	_, hasFolder := argumentValue(input, "folderId")
	recursive, err := boolArg(input, "recursive")
	if err != nil {
		return req, err
	}
	if hasTargets && hasFolder {
		return req, coded(codeInvalidArgument, "参数 \"targets\" 与 \"folderId\" 不能同时使用")
	}
	if recursive && !hasFolder {
		return req, coded(codeInvalidArgument, "参数 \"recursive\" 需要配合 \"folderId\" 使用")
	}
	if !hasTargets && !hasFolder {
		return req, coded(CodeMissingRequiredArgument, "需要提供 \"targets\"（笔记列表）或 \"folderId\"（收藏夹 ID）之一")
	}
	if hasFolder {
		if folderID == "" {
			return req, coded(codeInvalidArgument, "参数 \"folderId\" 不能为空")
		}
		req.folderID = folderID
		req.recursive = recursive
		return req, nil
	}
	if len(rawTargets) == 0 {
		return req, coded(codeInvalidArgument, "参数 \"targets\" 不能为空列表")
	}
	req.targets = make([]NoteTarget, 0, len(rawTargets))
	for _, raw := range rawTargets {
		target, err := ParseNoteTarget(raw)
		if err != nil {
			return req, err
		}
		req.targets = append(req.targets, target)
	}
	return req, nil
}

// resolvedBatchTarget 是批量读取解析后的笔记目录。
type resolvedBatchTarget struct {
	dir    string
	noteID string
}

// batchFolderContext 记录按收藏夹批量读取的元信息。
type batchFolderContext struct {
	folderID      string
	folderTitle   string
	recursive     bool
	hasSubfolders bool
}

// runReadNotes 批量读取多篇笔记或指定收藏夹（可选递归子收藏夹）内的全部笔记正文：
// 任一条笔记缺失、收藏夹不存在或后端报错均快速失败；支持 Markdown 拼接与 --json 结构化数组输出。
func runReadNotes(ctx context.Context, input ExecutionInput) ExecutionOutput {
	s, err := openSession(input, ActionReadNotes)
	if err != nil {
		return failure("open hyp session", err, ActionReadNotes, "", nil)
	}
	req, err := parseReadNotesRequest(input)
	if err != nil {
		return s.fail("parse read_notes request", err, nil)
	}
	resolved, folderCtx, err := s.resolveBatchTargets(ctx, req)
	if err != nil {
		meta := map[string]any{}
		if req.folderID != "" {
			meta["folderId"] = req.folderID
		}
		return s.fail("read notes", err, meta)
	}
	if len(resolved) == 0 {
		return s.emptyBatchReadOutput(folderCtx)
	}
	items, totalLines, err := s.loadBatchNoteItems(ctx, resolved)
	if err != nil {
		meta := map[string]any{}
		if req.folderID != "" {
			meta["folderId"] = req.folderID
		}
		return s.fail("read notes", err, meta)
	}
	return s.buildBatchReadOutput(items, totalLines, folderCtx)
}

func (s session) resolveBatchTargets(ctx context.Context, req readNotesRequest) ([]resolvedBatchTarget, *batchFolderContext, error) {
	if req.folderID != "" {
		return s.resolveFolderBatchTargets(ctx, req.folderID, req.recursive)
	}
	targets, err := s.resolveExplicitBatchTargets(ctx, req.targets)
	return targets, nil, err
}

func (s session) resolveExplicitBatchTargets(ctx context.Context, targets []NoteTarget) ([]resolvedBatchTarget, error) {
	needsIndex := false
	for _, target := range targets {
		if target.NoteID != "" {
			needsIndex = true
			break
		}
	}
	var index map[string]noteMeta
	if needsIndex {
		loaded, err := fetchRepoNoteIndex(ctx, s.client)
		if err != nil {
			return nil, fmt.Errorf("加载笔记索引失败：%w", err)
		}
		index = loaded
	}
	seenDir := map[string]bool{}
	out := make([]resolvedBatchTarget, 0, len(targets))
	for _, target := range targets {
		dir := target.Dir
		noteID := target.NoteID
		if dir == "" {
			meta, ok := index[noteID]
			if !ok || strings.TrimSpace(meta.Dir) == "" {
				return nil, coded(codeNoteNotFound, "笔记不存在：%s", noteID)
			}
			dir = strings.TrimSpace(meta.Dir)
		}
		if seenDir[dir] {
			continue
		}
		seenDir[dir] = true
		out = append(out, resolvedBatchTarget{dir: dir, noteID: noteID})
	}
	return out, nil
}

func (s session) resolveFolderBatchTargets(ctx context.Context, folderID string, recursive bool) ([]resolvedBatchTarget, *batchFolderContext, error) {
	doc, err := s.loadFavoritesDoc(ctx)
	if err != nil {
		return nil, nil, err
	}
	folder, ok := doc.Folders[folderID]
	if doc.RootFolderID == "" && len(doc.Folders) == 0 || !ok {
		return nil, nil, coded(CodeFolderNotFound, "收藏夹不存在：%s", folderID)
	}
	noteIDs, hasSubfolders := collectFolderReadNoteIDs(doc, folderID, recursive)
	folderCtx := &batchFolderContext{
		folderID:      folderID,
		folderTitle:   firstNonEmpty(folder.Title, folderID),
		recursive:     recursive,
		hasSubfolders: hasSubfolders,
	}
	if len(noteIDs) == 0 {
		return nil, folderCtx, nil
	}
	index, err := fetchRepoNoteIndex(ctx, s.client)
	if err != nil {
		return nil, nil, fmt.Errorf("加载笔记索引失败：%w", err)
	}
	seenDir := map[string]bool{}
	out := make([]resolvedBatchTarget, 0, len(noteIDs))
	for _, noteID := range noteIDs {
		meta, exists := index[noteID]
		if !exists || strings.TrimSpace(meta.Dir) == "" {
			return nil, nil, coded(codeNoteNotFound, "收藏夹 %s 中的笔记不存在：%s", folderID, noteID)
		}
		dir := strings.TrimSpace(meta.Dir)
		if seenDir[dir] {
			continue
		}
		seenDir[dir] = true
		out = append(out, resolvedBatchTarget{dir: dir, noteID: noteID})
	}
	return out, folderCtx, nil
}

// collectFolderReadNoteIDs 按收藏夹内顺序收集待读笔记 ID（去重保序，递归模式带环引用防护）。
func collectFolderReadNoteIDs(doc favoritesDoc, startID string, recursive bool) ([]string, bool) {
	seenNotes := map[string]bool{}
	seenFolders := map[string]bool{}
	out := make([]string, 0)
	hasSubfolders := false

	var walk func(folderID string, depth int)
	walk = func(folderID string, depth int) {
		if seenFolders[folderID] {
			return
		}
		seenFolders[folderID] = true
		for _, ref := range doc.RefsByFolderID[folderID] {
			switch strings.TrimSpace(ref.Kind) {
			case "note":
				id := strings.TrimSpace(ref.TargetID)
				if id != "" && !seenNotes[id] {
					seenNotes[id] = true
					out = append(out, id)
				}
			case "folder":
				target := strings.TrimSpace(ref.TargetID)
				if _, ok := doc.Folders[target]; !ok {
					continue
				}
				if depth == 0 {
					hasSubfolders = true
				}
				if recursive {
					walk(target, depth+1)
				}
			}
		}
	}
	walk(startID, 0)
	return out, hasSubfolders
}

func (s session) loadBatchNoteItems(ctx context.Context, targets []resolvedBatchTarget) ([]batchReadNoteItem, int, error) {
	items := make([]batchReadNoteItem, 0, len(targets))
	totalLines := 0
	for _, target := range targets {
		item, err := s.loadBatchNoteItem(ctx, target.dir)
		if err != nil {
			return nil, 0, err
		}
		items = append(items, item)
		totalLines += item.TotalLines
	}
	return items, totalLines, nil
}

func (s session) loadBatchNoteItem(ctx context.Context, dir string) (batchReadNoteItem, error) {
	manifest, err := s.loadManifest(ctx, dir)
	if err != nil {
		return batchReadNoteItem{}, err
	}
	docs := make([]noteFaceDoc, 0, len(manifest.Faces))
	for _, faceID := range orderedFaceIDs(*manifest) {
		doc, err := s.loadFaceDoc(ctx, dir, faceID)
		if err != nil {
			return batchReadNoteItem{}, err
		}
		docs = append(docs, doc)
	}
	sections, total := buildNoteSections(docs)
	rawLines := collectSectionRawLines(sections)
	rawContent := strings.Join(rawLines, "\n")
	rendered := renderFullNoteMarkdown(*manifest, dir, sections, total)
	return batchReadNoteItem{
		NoteID:      manifest.ID,
		Dir:         dir,
		Title:       manifest.Title,
		Description: manifest.Description,
		Tags:        nonNilStrings(manifest.Tags),
		Version:     int64(manifest.UpdatedAtMs),
		UpdatedAtMs: int64(manifest.UpdatedAtMs),
		TotalLines:  total,
		Faces:       faceWindowInfos(sections),
		RawContent:  rawContent,
		Content:     rendered,
	}, nil
}

func collectSectionRawLines(sections []noteSection) []string {
	out := make([]string, 0)
	for _, section := range sections {
		out = append(out, section.lines...)
	}
	return out
}

func renderFullNoteMarkdown(manifest noteManifest, dir string, sections []noteSection, total int) string {
	lines := append([]string{}, noteHeaderLines(manifest, dir, total, 1)...)
	for _, section := range sections {
		lines = append(lines, sectionHeader(section, len(sections), false))
		if len(section.lines) == 0 {
			lines = append(lines, "（空）")
			continue
		}
		lines = append(lines, section.lines...)
	}
	if len(sections) == 0 {
		lines = append(lines, "（没有可读的正文内容）")
	}
	return strings.Join(lines, "\n")
}

func batchReadHeaderLines(count int, folderCtx *batchFolderContext) []string {
	lines := []string{fmt.Sprintf("# 批量读取笔记（共 %d 篇）", count)}
	if folderCtx != nil {
		scope := "仅直属笔记"
		if folderCtx.recursive {
			scope = "含子收藏夹"
		}
		lines = append(lines, fmt.Sprintf("- 来源：收藏夹「%s」（%s，%s）", folderCtx.folderTitle, folderCtx.folderID, scope))
	} else {
		lines = append(lines, fmt.Sprintf("- 来源：指定笔记（%d 篇）", count))
	}
	return lines
}

func (s session) emptyBatchReadOutput(folderCtx *batchFolderContext) ExecutionOutput {
	lines := batchReadHeaderLines(0, folderCtx)
	lines = append(lines, "", fmt.Sprintf("收藏夹「%s」（%s）中没有可读取的笔记。", folderCtx.folderTitle, folderCtx.folderID))
	if !folderCtx.recursive && folderCtx.hasSubfolders {
		lines = append(lines, "（提示：该收藏夹包含子收藏夹，可加 --recursive 递归读取）")
	}
	facts := []resultFact{
		intFact("count", 0),
		intFact("totalLines", 0),
		textFact("folderId", folderCtx.folderID),
	}
	if folderCtx.recursive {
		facts = append(facts, textFact("recursive", "true"))
	}
	data := map[string]any{
		"mode":        "folder",
		"folderId":    folderCtx.folderID,
		"folderTitle": folderCtx.folderTitle,
		"recursive":   folderCtx.recursive,
		"count":       0,
		"totalLines":  0,
		"truncated":   false,
		"items":       []batchReadNoteItem{},
		"rawContent":  "",
	}
	metadata := map[string]any{
		"count":      0,
		"totalLines": 0,
		"folderId":   folderCtx.folderID,
		"recursive":  folderCtx.recursive,
		"data":       data,
	}
	return s.succeed(ActionReadNotes, strings.Join(lines, "\n")+"\n", facts, metadata)
}

func (s session) buildBatchReadOutput(items []batchReadNoteItem, totalLines int, folderCtx *batchFolderContext) ExecutionOutput {
	headerLines := batchReadHeaderLines(len(items), folderCtx)
	// 最小可读预算校验：连批量头部与首篇标题都装不下时快速失败，避免输出毫无信息的残片。
	minLines := append(append([]string{}, headerLines...), "", "---", "", fmt.Sprintf("## 笔记：%s", firstNonEmpty(items[0].Title, "未命名")))
	minRequired := runeCount(strings.Join(minLines, "\n"))
	if s.maxOutput < minRequired {
		suggested := minRequired + outputBudgetMargin
		meta := map[string]any{"suggestedMinOutputChars": suggested}
		if folderCtx != nil {
			meta["folderId"] = folderCtx.folderID
		}
		return s.fail("read notes", budgetTooSmallError(s.maxOutput, suggested), meta)
	}

	var builder strings.Builder
	builder.WriteString(strings.Join(headerLines, "\n"))
	for _, item := range items {
		builder.WriteString("\n\n---\n\n")
		builder.WriteString(item.Content)
	}
	builder.WriteString("\n")
	payload := builder.String()

	rawParts := make([]string, 0, len(items))
	for _, item := range items {
		if item.RawContent != "" {
			rawParts = append(rawParts, item.RawContent)
		}
	}
	rawContent := strings.Join(rawParts, "\n\n")
	if truncatedRaw, cut := truncateBody(rawContent, s.maxOutput); cut {
		rawContent = truncatedRaw
	}

	facts := []resultFact{intFact("count", len(items)), intFact("totalLines", totalLines)}
	mode := "targets"
	metadata := map[string]any{
		"count":      len(items),
		"totalLines": totalLines,
	}
	data := map[string]any{
		"mode":       mode,
		"count":      len(items),
		"totalLines": totalLines,
		"truncated":  false,
		"items":      items,
		"rawContent": rawContent,
	}
	if folderCtx != nil {
		mode = "folder"
		data["mode"] = mode
		data["folderId"] = folderCtx.folderID
		data["folderTitle"] = folderCtx.folderTitle
		data["recursive"] = folderCtx.recursive
		metadata["folderId"] = folderCtx.folderID
		metadata["recursive"] = folderCtx.recursive
		facts = append(facts, textFact("folderId", folderCtx.folderID))
		if folderCtx.recursive {
			facts = append(facts, textFact("recursive", "true"))
		}
	}
	metadata["data"] = data
	output := s.succeedWithHint(ActionReadNotes, payload, batchReadTruncationHint, facts, metadata)
	if output.Metadata["truncated"] == true {
		data["truncated"] = true
	}
	return output
}
