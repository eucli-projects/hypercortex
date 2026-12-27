package cli

import (
	"context"
	"fmt"
	"strings"

	"hyp-cli/internal/hypcore"
)

func runNoteGroup(ctx context.Context, args []string, ioStreams IO) int {
	sub, rest, err := splitSubcommand(args)
	if err != nil {
		return writeCLIError(ioStreams, "note", "", hasFlag(args, "--json", ""), err)
	}
	if sub == "" || strings.EqualFold(sub, "help") {
		printNoteHelp(ioStreams.Stdout)
		return 0
	}
	switch strings.ToLower(sub) {
	case "search":
		return runNoteSearch(ctx, rest, ioStreams)
	case "read":
		return runNoteRead(ctx, rest, ioStreams)
	case "relations":
		return runNoteRelations(ctx, rest, ioStreams)
	case "create":
		return runNoteCreate(ctx, rest, ioStreams)
	case "write":
		return runNoteWrite(ctx, rest, ioStreams)
	case "patch-face":
		return runNotePatchFace(ctx, rest, ioStreams)
	case "update-meta":
		return runNoteUpdateMeta(ctx, rest, ioStreams)
	case "append":
		return runNoteAppend(ctx, rest, ioStreams)
	case "delete", "rm":
		return runNoteDelete(ctx, rest, ioStreams)
	default:
		return runUnknownSubcommand(ioStreams, "note", sub, rest)
	}
}

func runNoteSearch(ctx context.Context, args []string, ioStreams IO) int {
	specs := []flagSpec{
		{name: "query", short: "q", kind: flagString},
		{name: "fields", kind: flagRepeatable},
		{name: "face-kinds", kind: flagRepeatable},
		{name: "folder-id", kind: flagString},
		{name: "unfiled", kind: flagBool},
		{name: "sort", kind: flagString},
		{name: "updated-from-ms", kind: flagString},
		{name: "updated-to-ms", kind: flagString},
		{name: "limit", kind: flagString},
		{name: "offset", kind: flagString},
	}
	pf, err := parseFlags(args, specs)
	if err != nil {
		return writeCLIError(ioStreams, hypcore.ActionSearchNotes, "", hasFlag(args, "--json", ""), err)
	}
	if pf.flagBool("help") {
		printNoteSearchHelp(ioStreams.Stdout)
		return 0
	}
	arguments, err := buildNoteSearchArguments(pf)
	if err != nil {
		return writeCLIError(ioStreams, hypcore.ActionSearchNotes, pf.str("repo"), pf.flagBool("json"), err)
	}
	return executeAction(ctx, ioStreams, hypcore.ActionSearchNotes, pf, arguments)
}

func buildNoteSearchArguments(pf *parsedFlags) (map[string]any, error) {
	arguments := map[string]any{}
	if pf.has("query") {
		arguments["query"] = pf.str("query")
	} else if len(pf.position) == 1 {
		arguments["query"] = pf.position[0]
	} else if len(pf.position) > 1 {
		return nil, fmt.Errorf("unexpected positional argument: %s", pf.position[1])
	}
	if pf.has("fields") {
		arguments["fields"] = splitRepeatableList(pf.list("fields"))
	}
	if pf.has("face-kinds") {
		arguments["faceKinds"] = splitRepeatableList(pf.list("face-kinds"))
	}
	if pf.has("folder-id") {
		arguments["folderId"] = pf.str("folder-id")
	}
	if pf.flagBool("unfiled") {
		if pf.has("folder-id") && strings.TrimSpace(pf.str("folder-id")) != "" {
			return nil, hypcore.Errorf(hypcore.CodeInvalidArgument, "--unfiled 与 --folder-id 不能同时使用")
		}
		arguments["unfiled"] = true
	}
	if pf.has("sort") {
		sortMode, err := hypcore.NormalizeNoteSearchSort(pf.str("sort"))
		if err != nil {
			return nil, err
		}
		if sortMode != "" {
			arguments["sort"] = sortMode
		}
	}
	if err := setNoteSearchRangeAndPageArgs(pf, arguments); err != nil {
		return nil, err
	}
	return arguments, nil
}

func setNoteSearchRangeAndPageArgs(pf *parsedFlags, arguments map[string]any) error {
	if pf.has("updated-from-ms") {
		v, err := pf.floatVal("updated-from-ms")
		if err != nil {
			return err
		}
		arguments["updatedFromMs"] = v
	}
	if pf.has("updated-to-ms") {
		v, err := pf.floatVal("updated-to-ms")
		if err != nil {
			return err
		}
		arguments["updatedToMs"] = v
	}
	if pf.has("limit") {
		v, err := pf.intVal("limit")
		if err != nil {
			return err
		}
		arguments["limit"] = v
	}
	if pf.has("offset") {
		v, err := pf.intVal("offset")
		if err != nil {
			return err
		}
		arguments["offset"] = v
	}
	return nil
}

func runNoteRead(ctx context.Context, args []string, ioStreams IO) int {
	specs := []flagSpec{
		{name: "dir", kind: flagRepeatable},
		{name: "note-id", kind: flagRepeatable},
		{name: "folder-id", kind: flagString},
		{name: "recursive", kind: flagBool},
		{name: "offset", kind: flagString},
		{name: "limit", kind: flagString},
		{name: "raw", kind: flagBool},
	}
	pf, err := parseFlags(args, specs)
	if err != nil {
		return writeCLIError(ioStreams, hypcore.ActionReadNote, "", hasFlag(args, "--json", ""), err)
	}
	if pf.flagBool("help") {
		printNoteReadHelp(ioStreams.Stdout)
		return 0
	}
	action, arguments, err := planNoteRead(pf)
	if err != nil {
		return writeCLIError(ioStreams, action, pf.str("repo"), pf.flagBool("json"), err)
	}
	return executeReadAction(ctx, ioStreams, action, pf, arguments)
}

// planNoteRead 将 `hyp note read` 的参数无歧义分派到单篇读（read_note）或批量读（read_notes）：
//   - --folder-id [--recursive]：按收藏夹批量读取；
//   - 多个位置参数，或重复 / 逗号分隔的 --note-id / --dir：多目标批量读取；
//   - 单个位置参数：含 `/` 或 `\` 视为 dir，否则视为 noteId；
//   - 单个 --dir / --note-id：保持既有单篇读取契约（同时提供时以 --dir 为准）。
func planNoteRead(pf *parsedFlags) (string, map[string]any, error) {
	hasFolder := pf.has("folder-id")
	recursive := pf.flagBool("recursive")
	hasDir := pf.has("dir")
	hasNoteID := pf.has("note-id")
	hasPos := len(pf.position) > 0

	if recursive && !hasFolder {
		return hypcore.ActionReadNotes, nil, hypcore.Errorf(hypcore.CodeInvalidArgument, "--recursive 需要配合 --folder-id 使用")
	}
	if hasFolder {
		return planFolderBatchRead(pf, hasPos, hasDir, hasNoteID, recursive)
	}
	if hasPos {
		return planPositionalNoteRead(pf, hasDir, hasNoteID)
	}
	return planFlagNoteRead(pf, hasDir, hasNoteID)
}

func planFolderBatchRead(pf *parsedFlags, hasPos bool, hasDir bool, hasNoteID bool, recursive bool) (string, map[string]any, error) {
	if hasPos || hasDir || hasNoteID {
		return hypcore.ActionReadNotes, nil, hypcore.Errorf(hypcore.CodeInvalidArgument, "--folder-id 不能与位置参数、--dir 或 --note-id 同时使用")
	}
	if err := rejectBatchWindowFlags(pf); err != nil {
		return hypcore.ActionReadNotes, nil, err
	}
	folderID := strings.TrimSpace(pf.str("folder-id"))
	if folderID == "" {
		return hypcore.ActionReadNotes, nil, hypcore.Errorf(hypcore.CodeInvalidArgument, "--folder-id 不能为空")
	}
	arguments := map[string]any{"folderId": folderID}
	if recursive {
		arguments["recursive"] = true
	}
	return hypcore.ActionReadNotes, arguments, nil
}

func planPositionalNoteRead(pf *parsedFlags, hasDir bool, hasNoteID bool) (string, map[string]any, error) {
	if hasDir || hasNoteID {
		return hypcore.ActionReadNote, nil, hypcore.Errorf(hypcore.CodeInvalidArgument, "不能同时使用位置参数与 --dir / --note-id")
	}
	if len(pf.position) == 1 {
		target, err := hypcore.ParseNoteTarget(pf.position[0])
		if err != nil {
			return hypcore.ActionReadNote, nil, err
		}
		arguments := map[string]any{}
		if target.Dir != "" {
			arguments["dir"] = target.Dir
		} else {
			arguments["noteId"] = target.NoteID
		}
		if err := attachReadWindowArgs(pf, arguments); err != nil {
			return hypcore.ActionReadNote, nil, err
		}
		return hypcore.ActionReadNote, arguments, nil
	}
	if err := rejectBatchWindowFlags(pf); err != nil {
		return hypcore.ActionReadNotes, nil, err
	}
	targets := make([]string, 0, len(pf.position))
	for _, raw := range pf.position {
		if _, err := hypcore.ParseNoteTarget(raw); err != nil {
			return hypcore.ActionReadNotes, nil, err
		}
		targets = append(targets, strings.TrimSpace(raw))
	}
	return hypcore.ActionReadNotes, map[string]any{"targets": targets}, nil
}

func planFlagNoteRead(pf *parsedFlags, hasDir bool, hasNoteID bool) (string, map[string]any, error) {
	if !hasDir && !hasNoteID {
		return hypcore.ActionReadNote, nil, hypcore.Errorf(hypcore.CodeMissingRequiredArgument, "需要指定要读取的笔记（位置参数、--note-id、--dir 或 --folder-id）")
	}
	dirs := splitRepeatableList(pf.list("dir"))
	noteIDs := splitRepeatableList(pf.list("note-id"))
	if hasDir && len(dirs) == 0 {
		return hypcore.ActionReadNote, nil, hypcore.Errorf(hypcore.CodeInvalidArgument, "--dir 不能为空")
	}
	if hasNoteID && len(noteIDs) == 0 {
		return hypcore.ActionReadNote, nil, hypcore.Errorf(hypcore.CodeInvalidArgument, "--note-id 不能为空")
	}
	if len(dirs) > 1 || len(noteIDs) > 1 {
		if hasDir && hasNoteID {
			return hypcore.ActionReadNotes, nil, hypcore.Errorf(hypcore.CodeInvalidArgument, "批量读取时请勿混用 --dir 与 --note-id；混合目标请直接作为位置参数传入")
		}
		if err := rejectBatchWindowFlags(pf); err != nil {
			return hypcore.ActionReadNotes, nil, err
		}
		targets := dirs
		if len(noteIDs) > 1 {
			targets = noteIDs
		}
		return hypcore.ActionReadNotes, map[string]any{"targets": targets}, nil
	}
	arguments := map[string]any{}
	if len(dirs) == 1 {
		arguments["dir"] = dirs[0]
	} else {
		arguments["noteId"] = noteIDs[0]
	}
	if err := attachReadWindowArgs(pf, arguments); err != nil {
		return hypcore.ActionReadNote, nil, err
	}
	return hypcore.ActionReadNote, arguments, nil
}

func attachReadWindowArgs(pf *parsedFlags, arguments map[string]any) error {
	if pf.has("offset") {
		v, err := pf.intVal("offset")
		if err != nil {
			return err
		}
		arguments["offset"] = v
	}
	if pf.has("limit") {
		v, err := pf.intVal("limit")
		if err != nil {
			return err
		}
		arguments["limit"] = v
	}
	return nil
}

func rejectBatchWindowFlags(pf *parsedFlags) error {
	if pf.has("offset") || pf.has("limit") {
		return hypcore.Errorf(hypcore.CodeInvalidArgument, "批量读取不支持 --offset / --limit 按行续读；单篇续读请传单个笔记，批量裁剪请使用 --max-output-chars")
	}
	return nil
}

func runNoteRelations(ctx context.Context, args []string, ioStreams IO) int {
	specs := []flagSpec{
		{name: "dir", kind: flagString},
		{name: "note-id", kind: flagString},
		{name: "radius", kind: flagString},
		{name: "direction", kind: flagString},
		{name: "section", kind: flagString},
		{name: "limit", kind: flagString},
		{name: "offset", kind: flagString},
	}
	pf, err := parseFlags(args, specs)
	if err != nil {
		return writeCLIError(ioStreams, hypcore.ActionNoteRelations, "", hasFlag(args, "--json", ""), err)
	}
	if pf.flagBool("help") {
		printNoteRelationsHelp(ioStreams.Stdout)
		return 0
	}
	arguments := map[string]any{}
	if pf.has("note-id") {
		arguments["noteId"] = pf.str("note-id")
	} else if pf.has("dir") {
		arguments["dir"] = pf.str("dir")
	} else if len(pf.position) == 1 {
		arguments["noteId"] = pf.position[0]
	} else if len(pf.position) > 1 {
		return writeCLIError(ioStreams, hypcore.ActionNoteRelations, pf.str("repo"), pf.flagBool("json"), fmt.Errorf("unexpected positional argument: %s", pf.position[1]))
	}
	if pf.has("radius") {
		v, err := pf.intVal("radius")
		if err != nil {
			return writeCLIError(ioStreams, hypcore.ActionNoteRelations, pf.str("repo"), pf.flagBool("json"), err)
		}
		arguments["radius"] = v
	}
	if pf.has("direction") {
		arguments["direction"] = pf.str("direction")
	}
	if pf.has("section") {
		arguments["section"] = pf.str("section")
	} else {
		// 分页参数只在分段模式下有意义：用 CLI 标志名快速失败，避免请求发出后才被拒绝。
		if pf.has("limit") {
			return writeCLIError(ioStreams, hypcore.ActionNoteRelations, pf.str("repo"), pf.flagBool("json"),
				hypcore.Errorf(hypcore.CodeInvalidArgument, "--limit 需要配合 --section 使用（--section nodes 或 --section edges）"))
		}
		if pf.has("offset") {
			return writeCLIError(ioStreams, hypcore.ActionNoteRelations, pf.str("repo"), pf.flagBool("json"),
				hypcore.Errorf(hypcore.CodeInvalidArgument, "--offset 需要配合 --section 使用（--section nodes 或 --section edges）"))
		}
	}
	if pf.has("limit") {
		v, err := pf.intVal("limit")
		if err != nil {
			return writeCLIError(ioStreams, hypcore.ActionNoteRelations, pf.str("repo"), pf.flagBool("json"), err)
		}
		arguments["limit"] = v
	}
	if pf.has("offset") {
		v, err := pf.intVal("offset")
		if err != nil {
			return writeCLIError(ioStreams, hypcore.ActionNoteRelations, pf.str("repo"), pf.flagBool("json"), err)
		}
		arguments["offset"] = v
	}
	return executeAction(ctx, ioStreams, hypcore.ActionNoteRelations, pf, arguments)
}

// executeReadAction 执行读动作；--raw 且非 --json 时只输出 metadata.data.rawContent（纯净正文行），
// 便于直接管道拼接。失败或非 raw 模式沿用统一的文本 / JSON 输出。
func executeReadAction(ctx context.Context, ioStreams IO, action string, pf *parsedFlags, arguments map[string]any) int {
	input, err := buildCoreInput(action, pf, arguments)
	if err != nil {
		return writeCLIError(ioStreams, action, pf.str("repo"), pf.flagBool("json"), err)
	}
	output := hypcore.Execute(ctx, input)
	if pf.flagBool("raw") && !pf.flagBool("json") && output.Status == hypcore.StatusSuccess {
		if raw := rawContentOf(output); raw != "" {
			writeLine(ioStreams.Stdout, raw)
		}
		return 0
	}
	return writeCoreOutput(ioStreams, output, pf.flagBool("json"))
}

// rawContentOf 从读动作的 metadata.data 中取出纯净正文行；缺失时回落到空串。
func rawContentOf(output hypcore.ExecutionOutput) string {
	data, ok := output.Metadata["data"].(map[string]any)
	if !ok {
		return ""
	}
	raw, _ := data["rawContent"].(string)
	return raw
}
