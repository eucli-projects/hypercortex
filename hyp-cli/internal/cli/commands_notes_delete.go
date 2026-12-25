package cli

import (
	"context"
	"fmt"
	"io"
	"strings"

	"hyp-cli/internal/hypcore"
)

// runNoteDelete 安全软删除笔记入回收站：支持纯数字/普通 noteId 与完整 dir 双寻址、
// --dry-run 只读预演、--expected-version 乐观锁与 --yes / --confirm 确认护栏。
func runNoteDelete(ctx context.Context, args []string, ioStreams IO) int {
	specs := []flagSpec{
		{name: "dir", kind: flagString},
		{name: "note-id", kind: flagString},
		{name: "expected-version", kind: flagString},
		{name: "dry-run", kind: flagBool},
		{name: "yes", kind: flagBool},
		{name: "confirm", kind: flagBool},
	}
	pf, err := parseFlags(args, specs)
	if err != nil {
		return writeCLIError(ioStreams, hypcore.ActionDeleteNote, "", hasFlag(args, "--json", ""), err)
	}
	if pf.flagBool("help") {
		printNoteDeleteHelp(ioStreams.Stdout)
		return 0
	}
	arguments, err := buildNoteDeleteArguments(pf)
	if err != nil {
		return writeCLIError(ioStreams, hypcore.ActionDeleteNote, pf.str("repo"), pf.flagBool("json"), err)
	}
	return executeAction(ctx, ioStreams, hypcore.ActionDeleteNote, pf, arguments)
}

func buildNoteDeleteArguments(pf *parsedFlags) (map[string]any, error) {
	arguments := map[string]any{}
	if err := applyNoteDeleteTarget(pf, arguments); err != nil {
		return nil, err
	}
	if pf.has("expected-version") {
		v, err := pf.floatVal("expected-version")
		if err != nil {
			return nil, err
		}
		arguments["expectedVersion"] = v
	}
	if pf.flagBool("dry-run") {
		arguments["dryRun"] = true
	}
	if pf.flagBool("yes") || pf.flagBool("confirm") {
		arguments["confirm"] = true
	}
	return arguments, nil
}

func applyNoteDeleteTarget(pf *parsedFlags, arguments map[string]any) error {
	hasDir := pf.has("dir")
	hasNoteID := pf.has("note-id")
	if len(pf.position) > 1 {
		return fmt.Errorf("unexpected positional argument: %s", pf.position[1])
	}
	if len(pf.position) == 1 {
		if hasDir || hasNoteID {
			return hypcore.Errorf(hypcore.CodeInvalidArgument, "不能同时使用位置参数与 --dir / --note-id")
		}
		target, err := hypcore.ParseNoteTarget(pf.position[0])
		if err != nil {
			return err
		}
		if target.Dir != "" {
			arguments["dir"] = target.Dir
		} else {
			arguments["noteId"] = target.NoteID
		}
		return nil
	}
	if !hasDir && !hasNoteID {
		return hypcore.Errorf(hypcore.CodeMissingRequiredArgument, "需要指定要删除的笔记（位置参数、--note-id 或 --dir）")
	}
	if hasDir {
		dir := strings.TrimSpace(pf.str("dir"))
		if dir == "" {
			return hypcore.Errorf(hypcore.CodeInvalidArgument, "--dir 不能为空")
		}
		arguments["dir"] = dir
	}
	if hasNoteID {
		noteID := strings.TrimSpace(pf.str("note-id"))
		if noteID == "" {
			return hypcore.Errorf(hypcore.CodeInvalidArgument, "--note-id 不能为空")
		}
		arguments["noteId"] = noteID
	}
	return nil
}

func printNoteDeleteHelp(w io.Writer) {
	writeText(w, `hyp note delete - 安全软删除笔记入回收站（别名：rm）

用法:
  hyp note delete (<noteId> | <dir> | --note-id <ID> | --dir <DIR>)
                  [--expected-version <V>] [--dry-run] [--yes | --confirm]

寻址:
  <noteId> | <dir>         位置参数：直接传纯数字或普通 noteId（如 20261206182720610）
                           或完整 dir 路径（如 Notes/2026-12/20261206182720610）
  --note-id <ID>           笔记 id
  --dir <DIR>              笔记目录

参数:
  --expected-version <V>   乐观锁版本（正整数，对应 data.version / updatedAtMs）；版本不一致时报 VERSION_CONFLICT（退出码 6）
  --dry-run                只读预演：返回将被删除的笔记摘要与受影响的收藏夹引用数，零真实修改（无需 --yes）
  --yes, --confirm         显式确认执行软删除（非 --dry-run 时必填，缺省报 CONFIRMATION_REQUIRED，退出码 2）

行为与恢复:
  默认且仅执行安全软删除（移入回收站），复用后端唯一权威删除路径：
  同步清理笔记索引、搜索索引、引用索引，并把该笔记在收藏夹中的引用随本体打包进回收站；
  事后可在 HyperCortex 界面回收站中恢复，原收藏夹归属会一并还原。

示例:
  hyp note delete -r notes 20261206182720610 --dry-run
  hyp note delete -r notes 20261206182720610 --expected-version 2000 --yes
  hyp note delete -r notes Notes/2026-12/20261206182720610 --confirm --json
`)
}
