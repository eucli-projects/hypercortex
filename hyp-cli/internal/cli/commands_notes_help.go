package cli

import "io"

func printNoteHelp(w io.Writer) {
	writeText(w, `hyp note - 笔记读写与引用关系

子命令:
  search       搜索 / 列出笔记（支持 --unfiled 筛孤儿笔记、--sort 按更新时间排序）
  read         读取笔记正文（原生支持 noteId / dir、多笔记与 --folder-id 批量读取、--raw）
  relations    查看引用 / 被引用关系（可按 nodes / edges 分段翻页）
  create       新建笔记（可一步写入正文）
  write        整篇写入面内容与元数据（标题可省略，沿用原标题）
  patch-face   精确改字（替换面内一段文本，支持单条或批量补丁）
  update-meta  修改笔记元数据（标题 / 简介 / 标签）
  append       在指定面末尾追加内容（自动补换行）
  delete       安全软删除笔记入回收站（支持 --dry-run、--expected-version 与 --yes/--confirm）

每个子命令都有专属帮助:
  hyp note <子命令> --help
`)
}

func printNoteSearchHelp(w io.Writer) {
	writeText(w, `hyp note search - 搜索笔记

用法:
  hyp note search [关键词] [--query/-q 关键词] [选项]

参数:
  --query, -q <TEXT>         关键词；也可作为唯一位置参数传入。省略时默认按更新时间倒序列出全部笔记
  --fields <f1,f2>           匹配维度，可重复或逗号分隔；可选 title/description/tags/content；缺省匹配全部维度
  --face-kinds <k1,k2>       面类型过滤，可重复或逗号分隔（半角 , 或全角 、 / ，）：
                             带关键词时，限定 content 匹配的面类型；
                             不带关键词（列表模式）时，只列出含有该类型面的笔记。
                             缺省为全部面；非法面类型报 UNKNOWN_FACE_KIND
  --folder-id <ID>           只在指定收藏夹（含嵌套子收藏夹）的笔记中搜索（与 --unfiled 互斥）
  --unfiled                  仅筛选未归入任何收藏夹的孤儿笔记（与 --folder-id 互斥）
  --sort <MODE>              排序方式：
                             relevance     相关性优先（缺省：有关键词按相关性，无关键词按更新时间倒序）
                             updated       按更新时间倒序（最新在前，兼容写法 updated-desc）
                             updated-asc   按更新时间正序（最早在前）
  --updated-from-ms <MS>     更新时间下限（毫秒时间戳，含）
  --updated-to-ms <MS>       更新时间上限（毫秒时间戳，含）
  --limit <N>                本次返回条数，必须为正整数；缺省由服务端取默认上限
  --offset <N>               在排序结果中的起始位置，必须 >= 0；缺省 0
                             单位：条。配合 nextOffset 续读下一页

示例:
  hyp note search -q 标题 --fields title,content --limit 20
  hyp note search --face-kinds markdown --offset 20 --limit 20
  hyp note search --unfiled --sort updated-asc --limit 50
  hyp note search -q 架构 --sort updated --json

输出:
  正文列出命中笔记；[hyp] 信息条含 count/total/nextOffset（启用时另含 unfiled/sort）。
  --json 时 data 内含 {items, kinds, unfiled, sort, total, limit, offset, nextOffset}，可直接程序化消费。
  0 条命中是正常成功（exit 0、count=0），不是错误；可按需转向其它关键词或放宽过滤条件。
`)
}

func printNoteReadHelp(w io.Writer) {
	writeText(w, `hyp note read - 读取笔记正文（支持单篇续读与多篇 / 收藏夹批量读取）

用法:
  单篇: hyp note read (<noteId> | <dir> | --note-id <ID> | --dir <DIR>) [--offset N] [--limit N] [--raw]
  批量: hyp note read <目标1> <目标2>... [--raw] [--json]
        hyp note read --note-id <ID1,ID2...> [--raw] [--json]
        hyp note read --dir <DIR1,DIR2...> [--raw] [--json]
        hyp note read --folder-id <ID> [--recursive] [--raw] [--json]

寻址与批量来源:
  <目标>             位置参数：直接传纯数字或普通 noteId（如 20261206182720610）或完整 dir
                     （如 Notes/2026-12/20261206182720610）；传多个位置参数即自动进入批量读取
  --dir <DIR>        笔记目录；可重复或逗号分隔传入多个进入批量读取
  --note-id <ID>     笔记 id；可重复或逗号分隔传入多个进入批量读取；单篇同时提供 --dir 与 --note-id 时以 --dir 为准
  --folder-id <ID>   按收藏夹批量读取其直属笔记（与位置参数 / --dir / --note-id 互斥）
  --recursive        配合 --folder-id 递归读取全部嵌套子收藏夹内的笔记（自动去重与环防护）

参数:
  --offset <N>       单篇起始行号，1 基，跨面连续；缺省 1。单位：行（仅单篇模式可用）
  --limit <N>        单篇本次最多返回的行数，正整数；缺省不限。单位：行（仅单篇模式可用）
  --raw              纯文本模式只输出纯净正文行（不含笔记 / 面装饰标题行），便于直接管道拼接；
                     批量模式按篇以空行拼接；与 --json 同时使用时仍输出结构化 JSON

乐观锁版本:
  data.version 与 data.updatedAtMs 是同一个版本令牌（笔记最后更新时间，毫秒时间戳），
  两者都可直接作为写命令的 --expected-version。

输出:
  单篇模式：正文含笔记头部与各面段落（空面显式渲染「（空）」）；[hyp] 信息条含 faces/lines/totalLines/nextOffset。
  metadata 始终包含 totalLines 与结构化 faces 清单：
    [{faceId, kind, title, empty, settings, startLine, endLine}]
    （1 基闭区间；空面 empty=true 时固定为 startLine=0, endLine=0，不占正文行）
  本次返回全是空白行时 metadata.blankOnly=true；offset 超出范围时正文明确写出总行数。
  批量模式：正文输出带 --- 分隔线的 Markdown 拼接；--json 时 data 为
    {mode, count, totalLines, truncated, items:[{noteId,dir,title,description,tags,version,updatedAtMs,totalLines,faces,rawContent,content}], rawContent}
    （收藏夹模式另含 folderId / folderTitle / recursive）。
  找不到任一条笔记（NOTE_NOT_FOUND）或收藏夹（FOLDER_NOT_FOUND）均快速失败（退出码 5）；
  预算连头部都装不下时报 OUTPUT_BUDGET_TOO_SMALL（附建议最小预算，退出码 2）。

示例:
  hyp note read -r notes 20261206182720610
  hyp note read -r notes Notes/2026-12/20261206182720610 --offset 1 --limit 100
  hyp note read -r notes 20261206182720610 20261207112233445 --json
  hyp note read -r notes --folder-id f_design --recursive --max-output-chars 20000
  hyp note read -r notes --note-id n1 --raw | wc -l
`)
}

func printNoteRelationsHelp(w io.Writer) {
	writeText(w, `hyp note relations - 查看引用 / 被引用关系

用法:
  hyp note relations (--note-id <ID> | --dir <DIR>) [选项]

寻址:
  --note-id <ID>     关注笔记 id；也可作为唯一位置参数传入
  --dir <DIR>        笔记目录；未提供 --note-id 时读取笔记清单解析出 noteId

参数:
  --radius <N>       关系半径（跳数），正整数；缺省 1
  --direction <D>    outgoing / incoming / both；缺省 both
  --section <S>      只取节点表（nodes）或边表（edges）；缺省返回整体
  --limit <N>        分段模式下本次返回条数，正整数；单位：条；必须配合 --section
  --offset <N>       分段模式下起始序号，1 基，正整数；单位：条；必须配合 --section

输出:
  正文含节点表与边表；分段模式 [hyp] 信息条含 section/count/nextOffset。
  --json 时 metadata.data 含 {noteId, radius, direction, nodes, edges}（分段模式另含 section/offset/count/nextOffset）。
`)
}

func printNoteCreateHelp(w io.Writer) {
	writeText(w, `hyp note create - 新建笔记（可一步写入正文）

用法:
  hyp note create [--title <T> | --title-file <PATH|->] [选项]
                  [--faces <JSON> | --faces-file <PATH|->]
                  [--face-kind <K> --face-id <ID> (--content <TEXT> | --content-file <PATH|->)]

参数:
  --title <T>              笔记标题；省略且无面时后端会拒绝（无面笔记至少需要标题）
  --title-file <PATH|->    从文件读取标题（"-" 从 stdin），自动修剪两端空白；适合含 & | < > ^ 等特殊字符的标题
  --note-description <D>   笔记简介
  --tags <t1,t2>           标签，可重复或逗号分隔
  --face-kinds <k1,k2>     面类型清单，可重复或逗号分隔（每种面类型最多一个面）
  --faces <JSON>           面内容数组，条目形如 {"faceId":"text","kind":"markdown","content":"..."}；
                           提供后创建成功会立即写入正文，一步完成
  --faces-file <PATH|->    从文件读取 --faces JSON（"-" 从 stdin）
  --face-kind <K>          单面快捷方式：面类型；省略时回退 --face-kinds（恰好 1 种则采用），否则默认 markdown
  --face-id <ID>           单面快捷方式：面标识（缺省用该类型的默认面）
  --content <TEXT>         单面正文内容
  --content-file <PATH|->  从文件读取单面正文（"-" 从 stdin）

说明:
  --faces/--faces-file 与单面快捷方式互斥；--title 与 --title-file 互斥。
  单面快捷方式省略 --face-kind 时：--face-kinds 恰好 1 种则自动采用，未传则默认 markdown；
  --face-kinds 含多种类型时须用 --face-kind 指明目标面。
  创建成功后若提供了正文，会立即调用 saveFaces 写入；写入失败会如实报告「笔记已创建、正文未写入」。

示例:
  hyp note create --title 新笔记 --tags 甲,乙 --face-kinds markdown --content "第一行"
  hyp note create --title-file title.txt --faces-file faces.json
`)
}

func printNoteWriteHelp(w io.Writer) {
	writeText(w, `hyp note write - 整篇写入面内容与元数据

用法:
  hyp note write (--dir <DIR> | --note-id <ID>) [--title <T> | --title-file <PATH|->] [选项]

寻址:
  --dir <DIR>        笔记目录；--note-id <ID> 可在未提供 dir 时经搜索索引精确解析目录
                     两者至少提供一个；同时提供时以 --dir 为准

参数:
  --title <T>              新标题；省略时沿用笔记原标题（不会再因占位标题静默改名）
  --title-file <PATH|->    从文件读取标题（"-" 从 stdin），适合含 & | < > ^ 等特殊字符
  --note-description <D>   简介（提供即覆盖，空串表示清空）
  --tags <t1,t2>           标签（提供即覆盖）
  --face-kinds <k1,k2>     面类型清单（每种面类型最多一个面）
  --faces <JSON>           面内容数组（条目字段仅 faceId / kind / content）
  --faces-file <PATH|->    从文件读取 --faces JSON
  --face-kind <K>          单面快捷方式：面类型；省略时依次回退：
                           --face-kinds 恰好 1 种 → 已有笔记的面清单推断（--face-id 命中该面则沿用其类型；
                           笔记只有 1 个面则沿用该面类型）→ 默认 markdown
  --face-id <ID>           单面快捷方式：面标识（缺省用该类型的默认面）
  --content <TEXT>         单面正文内容
  --content-file <PATH|->  从文件读取单面正文（"-" 从 stdin）
  --expected-version <V>   乐观锁版本（正整数）；与当前版本不一致时拒绝写入

说明:
  本动作只更新已有笔记，目录不存在时快速失败（新建请用 create）。
  省略 --face-kind 且提供了 --dir/--note-id 时，会依据已有笔记的面清单推断目标面类型。
  省略 title 时沿用原标题；省略 noteId 时沿用清单中的笔记 id。输出会标明标题是否变更。
  未提交的面保持不变。

示例:
  hyp note write --dir Notes/2026-12/n1 --face-kind markdown --face-id text --content-file body.md
  hyp note write --note-id n1 --title-file title.txt --expected-version 1700
`)
}

func printNotePatchFaceHelp(w io.Writer) {
	writeText(w, `hyp note patch-face - 精确改字（替换面内一段文本，支持批量补丁）

用法:
  hyp note patch-face (--dir <DIR> | --note-id <ID>) --face-id <ID> [选项]
  批量：--edits <JSON> 或 --edits-file <PATH|->（单个补丁对象或非空补丁对象数组）

参数:
  --dir <DIR>               笔记目录；--note-id <ID> 可替代，经搜索索引解析目录
  --face-id <ID>            目标面标识（必填）
  --old <TEXT>              待替换的旧文本（保留原文空白）
  --old-file <PATH|->       从文件读取旧文本（"-" 从 stdin）；与 --old 互斥
  --new <TEXT>              替换后的新文本；传空串表示删除旧文本（与 --new-file 互斥）
  --new-file <PATH|->       从文件读取新文本（"-" 从 stdin）
  --replace-all             替换全部匹配；缺省要求唯一匹配
  --edits <JSON>            批量补丁：单个对象或非空数组，每项 {old|oldString, new|newString, replaceAll?}
  --edits-file <PATH|->     从文件读取批量补丁 JSON（"-" 从 stdin）
  --expected-version <V>    乐观锁版本（正整数）

说明:
  --edits / --edits-file 与 --old / --old-file / --new / --new-file / --replace-all 互斥。
  批量补丁按数组顺序生效（后一项作用于前一项产出的文本），后端原子执行：
  任一项失败则整批不写盘、不推进版本；全部成功才保存一次。

示例:
  hyp note patch-face --dir Notes/2026-12/n1 --face-id text --old "旧" --new "新"
  hyp note patch-face --note-id n1 --face-id text --old "旧段" --new-file - < patch.txt
  hyp note patch-face --dir Notes/2026-12/n1 --face-id text --edits '[{"old":"旧1","new":"新1"},{"old":"旧2","new":"新2","replaceAll":true}]'
  PowerShell stdin 示例:
    @'
    [{"old":"旧片段1","new":"新片段1"},{"old":"旧片段2","new":"新片段2"}]
    '@ | hyp note patch-face --note-id <ID> --face-id text --edits-file -
`)
}

func printNoteUpdateMetaHelp(w io.Writer) {
	writeText(w, `hyp note update-meta - 修改笔记元数据

用法:
  hyp note update-meta (--dir <DIR> | --note-id <ID>)
                       [--title <T> | --title-file <PATH|->]
                       [--note-description <D>] [--tags <t1,t2>] [--expected-version <V>]

参数:
  --dir <DIR>               笔记目录；--note-id <ID> 可替代，经搜索索引解析目录
  --title <T>               新标题；--title-file <PATH|-> 从文件读取，适合含特殊字符的标题
  --note-description <D>    新简介；传空串表示清空
  --tags <t1,t2>            新标签清单；传空串表示清空
  --expected-version <V>    乐观锁版本（正整数）

说明:
  title / note-description / tags 至少提供一个；只改提交的字段，其余保持原值。

示例:
  hyp note update-meta --dir Notes/2026-12/n1 --title-file title.txt --tags 甲,乙
`)
}

func printNoteAppendHelp(w io.Writer) {
	writeText(w, `hyp note append - 在面末尾追加内容

用法:
  hyp note append (--dir <DIR> | --note-id <ID>) [--face-id <ID>]
                  (--content <TEXT> | --content-file <PATH|->) [--expected-version <V>]

参数:
  --dir <DIR>               笔记目录；--note-id <ID> 可替代，经搜索索引解析目录
  --face-id <ID>            目标面标识；省略时自动选择：单面笔记取该唯一面，
                            多面笔记回退 text
  --content <TEXT>          追加内容（不会自动补换行，工具会在原内容与追加内容之间补一个换行）
  --content-file <PATH|->   从文件读取追加内容（"-" 从 stdin）；与 --content 互斥
  --expected-version <V>    乐观锁版本（正整数）

说明:
  工具先读取该面当前内容，在末尾补换行后自动拼接写回，无需整篇覆写。
  面不存在时报 FACE_NOT_FOUND 并列出该笔记的全部面。

示例:
  hyp note append --dir Notes/2026-12/n1 --content "补充一段"
  hyp note append --note-id n1 --face-id text --content-file - < more.md
`)
}
