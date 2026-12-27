package cli

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"strings"

	"hyp-cli/internal/hypcore"
)

func runNoteCreate(ctx context.Context, args []string, ioStreams IO) int {
	specs := []flagSpec{
		{name: "title", kind: flagString},
		{name: "title-file", kind: flagString},
		{name: "note-description", kind: flagString},
		{name: "tags", kind: flagRepeatable},
		{name: "face-kinds", kind: flagRepeatable},
		{name: "faces", kind: flagString},
		{name: "faces-file", kind: flagString},
		{name: "face-kind", kind: flagString},
		{name: "face-id", kind: flagString},
		{name: "content", kind: flagString},
		{name: "content-file", kind: flagString},
	}
	pf, err := parseFlags(args, specs)
	if err != nil {
		return writeCLIError(ioStreams, hypcore.ActionCreateNote, "", hasFlag(args, "--json", ""), err)
	}
	if pf.flagBool("help") {
		printNoteCreateHelp(ioStreams.Stdout)
		return 0
	}
	if len(pf.position) > 0 {
		return writeCLIError(ioStreams, hypcore.ActionCreateNote, pf.str("repo"), pf.flagBool("json"), fmt.Errorf("unexpected positional argument: %s", pf.position[0]))
	}
	arguments := map[string]any{}
	title, err := textFlagOrFile(pf, "title", "title-file", ioStreams.Stdin)
	if err != nil {
		return writeCLIError(ioStreams, hypcore.ActionCreateNote, pf.str("repo"), pf.flagBool("json"), err)
	}
	if title != "" {
		arguments["title"] = title
	}
	if pf.has("note-description") {
		arguments["noteDescription"] = pf.str("note-description")
	}
	if pf.has("tags") {
		arguments["tags"] = splitRepeatableList(pf.list("tags"))
	}
	faceKinds := splitRepeatableList(pf.list("face-kinds"))
	if pf.has("face-kinds") {
		arguments["faceKinds"] = faceKinds
	}
	faces, err := collectFacesArg(pf, ioStreams.Stdin)
	if err != nil {
		return writeCLIError(ioStreams, hypcore.ActionCreateNote, pf.str("repo"), pf.flagBool("json"), err)
	}
	// 建笔记前必须先完整校验面清单：后端一旦建出笔记，正文写入失败就会留下孤儿笔记。
	if err := validateFacesForWrite(faces, faceKinds); err != nil {
		return writeCLIError(ioStreams, hypcore.ActionCreateNote, pf.str("repo"), pf.flagBool("json"), err)
	}
	if len(faces) > 0 {
		arguments["faces"] = faces
	}
	return executeAction(ctx, ioStreams, hypcore.ActionCreateNote, pf, arguments)
}

func runNoteWrite(ctx context.Context, args []string, ioStreams IO) int {
	specs := []flagSpec{
		{name: "dir", kind: flagString},
		{name: "note-id", kind: flagString},
		{name: "title", kind: flagString},
		{name: "title-file", kind: flagString},
		{name: "note-description", kind: flagString},
		{name: "tags", kind: flagRepeatable},
		{name: "face-kinds", kind: flagRepeatable},
		{name: "faces", kind: flagString},
		{name: "faces-file", kind: flagString},
		{name: "face-id", kind: flagString},
		{name: "face-kind", kind: flagString},
		{name: "content", kind: flagString},
		{name: "content-file", kind: flagString},
		{name: "expected-version", kind: flagString},
	}
	pf, err := parseFlags(args, specs)
	if err != nil {
		return writeCLIError(ioStreams, hypcore.ActionWriteNote, "", hasFlag(args, "--json", ""), err)
	}
	if pf.flagBool("help") {
		printNoteWriteHelp(ioStreams.Stdout)
		return 0
	}
	if len(pf.position) > 0 {
		return writeCLIError(ioStreams, hypcore.ActionWriteNote, pf.str("repo"), pf.flagBool("json"), fmt.Errorf("unexpected positional argument: %s", pf.position[0]))
	}
	arguments := map[string]any{}
	if pf.has("dir") {
		arguments["dir"] = pf.str("dir")
	}
	if pf.has("note-id") {
		arguments["noteId"] = pf.str("note-id")
	}
	// 标题可省略：省略时沿用原标题，不再需要传占位标题。
	title, err := textFlagOrFile(pf, "title", "title-file", ioStreams.Stdin)
	if err != nil {
		return writeCLIError(ioStreams, hypcore.ActionWriteNote, pf.str("repo"), pf.flagBool("json"), err)
	}
	if title != "" {
		arguments["title"] = title
	}
	if pf.has("note-description") {
		arguments["noteDescription"] = pf.str("note-description")
	}
	if pf.has("tags") {
		arguments["tags"] = splitRepeatableList(pf.list("tags"))
	}
	faceKinds := splitRepeatableList(pf.list("face-kinds"))
	if pf.has("face-kinds") {
		arguments["faceKinds"] = faceKinds
	}
	if pf.has("expected-version") {
		v, err := pf.floatVal("expected-version")
		if err != nil {
			return writeCLIError(ioStreams, hypcore.ActionWriteNote, pf.str("repo"), pf.flagBool("json"), err)
		}
		arguments["expectedVersion"] = v
	}
	// 寻址校验先于面内容收集：缺 --dir / --note-id 时不必再读文件或推断面类型。
	if _, hasDir := arguments["dir"]; !hasDir {
		if _, hasNoteID := arguments["noteId"]; !hasNoteID {
			return writeCLIError(ioStreams, hypcore.ActionWriteNote, pf.str("repo"), pf.flagBool("json"),
				hypcore.Errorf(hypcore.CodeMissingRequiredArgument, "需要 --dir 或 --note-id 之一来定位要写入的笔记"))
		}
	}
	// 单面快捷方式省略 --face-kind 时，可依据已有笔记的面清单推断目标面类型。
	pf.singleFaceKindInferrer = func(faceID string) (string, error) {
		return inferExistingFaceKind(ctx, pf, arguments, faceID), nil
	}
	faces, err := collectFacesArg(pf, ioStreams.Stdin)
	if err != nil {
		return writeCLIError(ioStreams, hypcore.ActionWriteNote, pf.str("repo"), pf.flagBool("json"), err)
	}
	if err := validateFacesForWrite(faces, faceKinds); err != nil {
		return writeCLIError(ioStreams, hypcore.ActionWriteNote, pf.str("repo"), pf.flagBool("json"), err)
	}
	if len(faces) > 0 {
		arguments["faces"] = faces
	}
	return executeAction(ctx, ioStreams, hypcore.ActionWriteNote, pf, arguments)
}

// inferExistingFaceKind 在 note write 的单面快捷方式省略 --face-kind 时，
// 从已有笔记的面清单推断目标面类型：
//   - --face-id 命中已有面：直接沿用该面的类型；
//   - 笔记恰好只有一个面：沿用该面的类型；
//   - 其余情况返回空串，交由 singleFaceKind 的既有规则继续判断。
//
// 读取失败（笔记尚不存在、网络错误等）不阻断推断：回落既有规则，最终写盘结果以后端裁决为准。
func inferExistingFaceKind(ctx context.Context, pf *parsedFlags, arguments map[string]any, faceID string) string {
	request := map[string]any{}
	for _, key := range []string{"dir", "noteId"} {
		if value, ok := arguments[key]; ok {
			request[key] = value
		}
	}
	input, err := buildCoreInput(hypcore.ActionListFaces, pf, request)
	if err != nil {
		return ""
	}
	output := hypcore.Execute(ctx, input)
	if output.Status != hypcore.StatusSuccess {
		return ""
	}
	data, ok := output.Metadata["data"].(map[string]any)
	if !ok {
		return ""
	}
	faces, _ := data["faces"].([]hypcore.FaceInfo)
	order, _ := data["faceOrder"].([]string)
	return faceKindOf(faceID, faces, order)
}

// faceKindOf 按面标识或「笔记只有一个面」的规则挑出目标面类型；无法确定时返回空串。
func faceKindOf(faceID string, faces []hypcore.FaceInfo, order []string) string {
	kindByID := make(map[string]string, len(faces))
	for _, face := range faces {
		if strings.TrimSpace(face.FaceID) != "" && strings.TrimSpace(face.Kind) != "" {
			kindByID[face.FaceID] = face.Kind
		}
	}
	if kind, ok := kindByID[faceID]; ok {
		return kind
	}
	if len(order) == 1 {
		return kindByID[order[0]]
	}
	if len(kindByID) == 1 {
		for _, kind := range kindByID {
			return kind
		}
	}
	return ""
}

func runNotePatchFace(ctx context.Context, args []string, ioStreams IO) int {
	specs := []flagSpec{
		{name: "dir", kind: flagString},
		{name: "note-id", kind: flagString},
		{name: "face-id", kind: flagString},
		{name: "old", kind: flagString},
		{name: "old-file", kind: flagString},
		{name: "new", kind: flagString},
		{name: "new-file", kind: flagString},
		{name: "replace-all", kind: flagBool},
		{name: "edits", kind: flagString},
		{name: "edits-file", kind: flagString},
		{name: "expected-version", kind: flagString},
	}
	pf, err := parseFlags(args, specs)
	if err != nil {
		return writeCLIError(ioStreams, hypcore.ActionPatchFace, "", hasFlag(args, "--json", ""), err)
	}
	if pf.flagBool("help") {
		printNotePatchFaceHelp(ioStreams.Stdout)
		return 0
	}
	if len(pf.position) > 0 {
		return writeCLIError(ioStreams, hypcore.ActionPatchFace, pf.str("repo"), pf.flagBool("json"), fmt.Errorf("unexpected positional argument: %s", pf.position[0]))
	}
	if pf.has("old") && pf.has("old-file") {
		return writeCLIError(ioStreams, hypcore.ActionPatchFace, pf.str("repo"), pf.flagBool("json"), fmt.Errorf("cannot specify both --old and --old-file"))
	}
	if pf.has("new") && pf.has("new-file") {
		return writeCLIError(ioStreams, hypcore.ActionPatchFace, pf.str("repo"), pf.flagBool("json"), fmt.Errorf("cannot specify both --new and --new-file"))
	}
	arguments := map[string]any{}
	if pf.has("dir") {
		arguments["dir"] = pf.str("dir")
	}
	if pf.has("note-id") {
		arguments["noteId"] = pf.str("note-id")
	}
	if pf.has("face-id") {
		arguments["faceId"] = pf.str("face-id")
	}
	edits, err := collectPatchFaceEdits(pf, ioStreams.Stdin)
	if err != nil {
		return writeCLIError(ioStreams, hypcore.ActionPatchFace, pf.str("repo"), pf.flagBool("json"), err)
	}
	if edits != nil {
		arguments["edits"] = edits
	} else if err := collectClassicPatchArguments(pf, ioStreams.Stdin, arguments); err != nil {
		return writeCLIError(ioStreams, hypcore.ActionPatchFace, pf.str("repo"), pf.flagBool("json"), err)
	}
	if pf.has("expected-version") {
		v, err := pf.floatVal("expected-version")
		if err != nil {
			return writeCLIError(ioStreams, hypcore.ActionPatchFace, pf.str("repo"), pf.flagBool("json"), err)
		}
		arguments["expectedVersion"] = v
	}
	return executeAction(ctx, ioStreams, hypcore.ActionPatchFace, pf, arguments)
}

// collectClassicPatchArguments 填充经典单段替换参数：--old/--old-file 与 --new/--new-file。
func collectClassicPatchArguments(pf *parsedFlags, stdin io.Reader, arguments map[string]any) error {
	if pf.has("old") {
		arguments["oldString"] = pf.str("old")
	} else if pf.has("old-file") {
		text, err := readTextFromFileOrStdin(pf.str("old-file"), stdin)
		if err != nil {
			return err
		}
		arguments["oldString"] = text
	}
	if pf.has("new") {
		arguments["newString"] = pf.str("new")
	} else if pf.has("new-file") {
		text, err := readTextFromFileOrStdin(pf.str("new-file"), stdin)
		if err != nil {
			return err
		}
		arguments["newString"] = text
	}
	if pf.has("replace-all") {
		arguments["replaceAll"] = pf.flagBool("replace-all")
	}
	return nil
}

// collectPatchFaceEdits 读取并校验批量补丁参数：--edits <JSON> 或 --edits-file <PATH|->。
// 两类参数互斥，且不得与经典单条参数（--old/--old-file/--new/--new-file/--replace-all）混用。
// 未提供批量补丁时返回 nil（走经典单条通道）；JSON 语法错误归入 INVALID_JSON，
// 补丁结构错误归入 INVALID_ARGUMENT——两者都在发请求前快速失败。
func collectPatchFaceEdits(pf *parsedFlags, stdin io.Reader) ([]map[string]any, error) {
	classicFlags := []string{"old", "old-file", "new", "new-file", "replace-all"}
	if pf.has("edits") && pf.has("edits-file") {
		return nil, hypcore.Errorf(hypcore.CodeInvalidArgument, "cannot specify both --edits and --edits-file")
	}
	hasEdits := pf.has("edits") || pf.has("edits-file")
	if !hasEdits {
		return nil, nil
	}
	for _, name := range classicFlags {
		if pf.has(name) {
			return nil, hypcore.Errorf(hypcore.CodeInvalidArgument,
				"cannot combine --edits / --edits-file with --%s：批量补丁请把全部修改写入 JSON，单条替换请改用 --old / --new", name)
		}
	}
	label := "--edits"
	raw := pf.str("edits")
	if pf.has("edits-file") {
		label = "--edits-file"
		text, err := readTextFromFileOrStdin(pf.str("edits-file"), stdin)
		if err != nil {
			return nil, err
		}
		raw = text
	}
	return decodePatchFaceEdits(raw, label)
}

// decodePatchFaceEdits 解析批量补丁 JSON：顶层可以是单个补丁对象或非空补丁对象数组；
// 语法错误归入 INVALID_JSON，结构错误（空数组、未知键、别名冲突、缺失必填项）归入 INVALID_ARGUMENT。
// 解析复用引擎的规范化逻辑（hypcore.NormalizePatchEdits），CLI 与 hyp exec 的校验口径完全一致。
func decodePatchFaceEdits(raw string, label string) ([]map[string]any, error) {
	// 容忍文件 / stdin 开头的 UTF-8 BOM（Windows 下用 PowerShell 重定向生成的文件常带 BOM）。
	trimmed := strings.TrimSpace(strings.TrimPrefix(raw, "\ufeff"))
	if trimmed == "" {
		return nil, hypcore.Errorf(hypcore.CodeInvalidArgument, "%s 内容为空：需要传入补丁对象或非空补丁对象数组", label)
	}
	var value any
	if err := json.Unmarshal([]byte(trimmed), &value); err != nil {
		return nil, jsonSyntaxError(label, err)
	}
	return hypcore.NormalizePatchEdits(value)
}

func runNoteUpdateMeta(ctx context.Context, args []string, ioStreams IO) int {
	specs := []flagSpec{
		{name: "dir", kind: flagString},
		{name: "note-id", kind: flagString},
		{name: "title", kind: flagString},
		{name: "title-file", kind: flagString},
		{name: "note-description", kind: flagString},
		{name: "tags", kind: flagRepeatable},
		{name: "expected-version", kind: flagString},
	}
	pf, err := parseFlags(args, specs)
	if err != nil {
		return writeCLIError(ioStreams, hypcore.ActionUpdateNoteMetadata, "", hasFlag(args, "--json", ""), err)
	}
	if pf.flagBool("help") {
		printNoteUpdateMetaHelp(ioStreams.Stdout)
		return 0
	}
	if len(pf.position) > 0 {
		return writeCLIError(ioStreams, hypcore.ActionUpdateNoteMetadata, pf.str("repo"), pf.flagBool("json"), fmt.Errorf("unexpected positional argument: %s", pf.position[0]))
	}
	if pf.has("title") && pf.has("title-file") {
		return writeCLIError(ioStreams, hypcore.ActionUpdateNoteMetadata, pf.str("repo"), pf.flagBool("json"), fmt.Errorf("cannot specify both --title and --title-file"))
	}
	arguments := map[string]any{}
	if pf.has("dir") {
		arguments["dir"] = pf.str("dir")
	}
	if pf.has("note-id") {
		arguments["noteId"] = pf.str("note-id")
	}
	title, err := textFlagOrFile(pf, "title", "title-file", ioStreams.Stdin)
	if err != nil {
		return writeCLIError(ioStreams, hypcore.ActionUpdateNoteMetadata, pf.str("repo"), pf.flagBool("json"), err)
	}
	if pf.has("title") || pf.has("title-file") {
		arguments["title"] = title
	}
	if pf.has("note-description") {
		arguments["noteDescription"] = pf.str("note-description")
	}
	if pf.has("tags") {
		arguments["tags"] = splitRepeatableList(pf.list("tags"))
	}
	if pf.has("expected-version") {
		v, err := pf.floatVal("expected-version")
		if err != nil {
			return writeCLIError(ioStreams, hypcore.ActionUpdateNoteMetadata, pf.str("repo"), pf.flagBool("json"), err)
		}
		arguments["expectedVersion"] = v
	}
	return executeAction(ctx, ioStreams, hypcore.ActionUpdateNoteMetadata, pf, arguments)
}

func runNoteAppend(ctx context.Context, args []string, ioStreams IO) int {
	specs := []flagSpec{
		{name: "dir", kind: flagString},
		{name: "note-id", kind: flagString},
		{name: "face-id", kind: flagString},
		{name: "content", kind: flagString},
		{name: "content-file", kind: flagString},
		{name: "expected-version", kind: flagString},
	}
	pf, err := parseFlags(args, specs)
	if err != nil {
		return writeCLIError(ioStreams, hypcore.ActionAppendNote, "", hasFlag(args, "--json", ""), err)
	}
	if pf.flagBool("help") {
		printNoteAppendHelp(ioStreams.Stdout)
		return 0
	}
	if len(pf.position) > 0 {
		return writeCLIError(ioStreams, hypcore.ActionAppendNote, pf.str("repo"), pf.flagBool("json"), fmt.Errorf("unexpected positional argument: %s", pf.position[0]))
	}
	if pf.has("content") && pf.has("content-file") {
		return writeCLIError(ioStreams, hypcore.ActionAppendNote, pf.str("repo"), pf.flagBool("json"), fmt.Errorf("cannot specify both --content and --content-file"))
	}
	if !pf.has("content") && !pf.has("content-file") {
		return writeCLIError(ioStreams, hypcore.ActionAppendNote, pf.str("repo"), pf.flagBool("json"), fmt.Errorf("either --content or --content-file is required"))
	}
	arguments := map[string]any{}
	if pf.has("dir") {
		arguments["dir"] = pf.str("dir")
	}
	if pf.has("note-id") {
		arguments["noteId"] = pf.str("note-id")
	}
	if pf.has("face-id") {
		arguments["faceId"] = pf.str("face-id")
	}
	if pf.has("content") {
		arguments["content"] = pf.str("content")
	} else {
		text, err := readTextFromFileOrStdin(pf.str("content-file"), ioStreams.Stdin)
		if err != nil {
			return writeCLIError(ioStreams, hypcore.ActionAppendNote, pf.str("repo"), pf.flagBool("json"), err)
		}
		arguments["content"] = text
	}
	if pf.has("expected-version") {
		v, err := pf.floatVal("expected-version")
		if err != nil {
			return writeCLIError(ioStreams, hypcore.ActionAppendNote, pf.str("repo"), pf.flagBool("json"), err)
		}
		arguments["expectedVersion"] = v
	}
	return executeAction(ctx, ioStreams, hypcore.ActionAppendNote, pf, arguments)
}

// textFlagOrFile 读取字符串标志，支持 --xxx-file 从文件（或 "-" 从 stdin）读入并修剪两端空白。
func textFlagOrFile(pf *parsedFlags, name string, fileName string, stdin io.Reader) (string, error) {
	if pf.has(name) && pf.has(fileName) {
		return "", fmt.Errorf("cannot specify both --%s and --%s", name, fileName)
	}
	if pf.has(fileName) {
		text, err := readTextFromFileOrStdin(pf.str(fileName), stdin)
		if err != nil {
			return "", err
		}
		return strings.TrimSpace(text), nil
	}
	return pf.str(name), nil
}

// collectFacesArg 汇总面内容参数：--faces JSON / --faces-file，或单面快捷方式
// --face-kind + --face-id + --content / --content-file；两种方式互斥。
// 单面快捷方式省略 --face-kind 时按 singleFaceKind 的规则推断类型。
func collectFacesArg(pf *parsedFlags, stdin io.Reader) ([]any, error) {
	hasBulk := pf.has("faces") || pf.has("faces-file")
	hasSingle := pf.has("face-kind") || pf.has("face-id") || pf.has("content") || pf.has("content-file")
	if pf.has("faces") && pf.has("faces-file") {
		return nil, hypcore.Errorf(hypcore.CodeInvalidArgument, "不能同时传入 --faces 与 --faces-file")
	}
	if hasBulk && hasSingle {
		return nil, hypcore.Errorf(hypcore.CodeInvalidArgument, "不能混用 --faces/--faces-file 与单面参数（--face-kind/--face-id/--content/--content-file）")
	}
	if hasBulk {
		raw := pf.str("faces")
		label := "--faces"
		if pf.has("faces-file") {
			text, err := readTextFromFileOrStdin(pf.str("faces-file"), stdin)
			if err != nil {
				return nil, err
			}
			raw = text
			label = "--faces-file"
		}
		items, err := decodeJSONArray(raw, label)
		if err != nil {
			return nil, err
		}
		faces := make([]any, 0, len(items))
		for index, item := range items {
			entry, ok := item.(map[string]any)
			if !ok {
				return nil, hypcore.Errorf(hypcore.CodeInvalidArgument, "%s 第 %d 项必须是对象（例如 {\"kind\":\"markdown\",\"content\":\"...\"}）", label, index+1)
			}
			faces = append(faces, entry)
		}
		return faces, nil
	}
	if !hasSingle {
		return nil, nil
	}
	if pf.has("content") && pf.has("content-file") {
		return nil, hypcore.Errorf(hypcore.CodeInvalidArgument, "不能同时传入 --content 与 --content-file")
	}
	kind, err := singleFaceKind(pf)
	if err != nil {
		return nil, err
	}
	entry := map[string]any{"kind": kind}
	if pf.has("face-id") {
		entry["faceId"] = pf.str("face-id")
	}
	if pf.has("content") {
		entry["content"] = pf.str("content")
	} else if pf.has("content-file") {
		text, err := readTextFromFileOrStdin(pf.str("content-file"), stdin)
		if err != nil {
			return nil, err
		}
		entry["content"] = text
	}
	return []any{entry}, nil
}

// validateFacesForWrite 在发请求前本地校验面清单：
//   - 每项必须带非空 kind；
//   - 同一清单内同一面类型最多出现一次（--faces 里两个同类型面，或 --face-kinds 重复声明）。
//
// --faces 写入面的类型与 --face-kinds 声明的类型相同是正常用法（声明 + 一步写正文），
// 不属于重复面。快速失败可避免「后端已建笔记、正文却因校验失败写不进去」的孤儿笔记。
func validateFacesForWrite(faces []any, faceKinds []string) error {
	seen := map[string]bool{}
	for index, item := range faces {
		entry, ok := item.(map[string]any)
		if !ok {
			return hypcore.Errorf(hypcore.CodeInvalidArgument, "--faces 第 %d 项必须是对象（例如 {\"kind\":\"markdown\",\"content\":\"...\"}）", index+1)
		}
		kind, _ := entry["kind"].(string)
		kind = strings.TrimSpace(kind)
		if kind == "" {
			return hypcore.Errorf(hypcore.CodeInvalidArgument, "--faces 第 %d 项缺少 kind 字段（例如 \"kind\":\"markdown\"）", index+1)
		}
		if seen[kind] {
			return hypcore.Errorf(hypcore.CodeDuplicateFaceKind,
				"面类型 %s 最多只能有一个面（--faces 第 %d 项重复）；额外内容请合并到同一面，或使用其他面类型", kind, index+1)
		}
		seen[kind] = true
	}
	declared := map[string]bool{}
	for index, kind := range faceKinds {
		trimmed := strings.TrimSpace(kind)
		if trimmed == "" {
			continue
		}
		if declared[trimmed] {
			return hypcore.Errorf(hypcore.CodeDuplicateFaceKind,
				"面类型 %s 最多只能有一个面（--face-kinds 第 %d 项重复）；额外内容请合并到同一面，或使用其他面类型", trimmed, index+1)
		}
		declared[trimmed] = true
	}
	return nil
}

// singleFaceKind 决定单面快捷方式的面类型：显式 --face-kind 优先；
// 省略时回退 --face-kinds 清单（恰好 1 种时自动采用）；
// 再回退调用方挂载的推断器（如 note write 依据已有笔记的面清单推断）；
// 最后仅当未指定 --face-id 或 --face-id 为 text 才默认 markdown。
// 其余情况（多种 --face-kinds、或无法推断的非 text --face-id）快速失败，不做无依据猜测。
func singleFaceKind(pf *parsedFlags) (string, error) {
	if pf.has("face-kind") {
		if kind := strings.TrimSpace(pf.str("face-kind")); kind != "" {
			return kind, nil
		}
	}
	faceKinds := splitRepeatableList(pf.list("face-kinds"))
	switch len(faceKinds) {
	case 1:
		return faceKinds[0], nil
	case 0:
	default:
		return "", hypcore.Errorf(hypcore.CodeInvalidArgument,
			"--face-kinds 含多种面类型（%s）；请用 --face-kind 指明目标面类型", strings.Join(faceKinds, ","))
	}
	faceID := strings.TrimSpace(pf.str("face-id"))
	if pf.singleFaceKindInferrer != nil {
		if kind, err := pf.singleFaceKindInferrer(faceID); err != nil {
			return "", err
		} else if kind != "" {
			return kind, nil
		}
	}
	if faceID == "" || faceID == "text" {
		return "markdown", nil
	}
	return "", hypcore.Errorf(hypcore.CodeInvalidArgument,
		"--face-id %q 缺少 --face-kind（无法从已有笔记推断该面的类型）；请显式传入 --face-kind <面类型>", faceID)
}
