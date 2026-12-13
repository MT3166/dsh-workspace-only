# 工作区边界

**一项工具调用，只要会读到工作区以外的文件或信息，就不执行。**

DSH 自带的 `workspace-write` 沙箱只约束**写**：写工作区外会被拦，读工作区外一律放行。`danger-full-access` 连写也不拦。这个插件补的是读的一侧：每次工具调用派发之前先判一次作用范围，越界就拒，绝不把越界的内容带回上下文。

## 判定顺序

0. **会话模式门控**。先读宿主报告的会话沙箱模式（`sandboxPolicy.resolve({ session }).mode`）。只有 `modes` 里列出的模式才受约束，默认 `['read-only', 'workspace-write']`——用户在会话里把权限放开到 `danger-full-access`（完全权限），这一行就完全不介入，连路径检查都不做；一退回受限模式，拦截立即恢复。宿主叫不出模式时仍然拦截（缺一个答案不得放开读取）。

1. **调用自己写明的路径**。工具参数里名字像路径的那些（`file_path`、`path`、`sourcePaths`、`output_directory`、`files[].path`、`source_map.path` ……）按工具自己的解析方式解析：相对路径相对会话工作目录，`~` 展开为家目录，符号链接按真实落点算，大小写按所在文件系统折叠。落点不在工作区内、也不在允许根内 → 立即拒绝，不调用任何模型（毫秒级）。
2. **命令行**。shell 类工具（`ops_bash`、`pwsh` 等）的命令串会被扫出 `C:\x`、`\\server\share`、`~/x`、`/etc/x`、`../x` 这类绝对或上游路径，逐个做同样的判定；命令里出现 `cd ..` 这种先爬出工作目录、之后路径就无法在本机解析的写法，也直接拒绝。
3. **System One**。剩下两类交给快速决策模型（默认 `vllm-sr/d3-ultra`，经 DSH 自己的 `llm` 服务调用，复用 System Two 的路由与凭据）：命令行里没写越界路径的命令，问它"这条命令会不会读到工作区外"；`reviewUnclassified` 打开时，连不写路径的调用也一并问。概率 ≥ `denyAt` 就拒绝。

## 拒绝的后果

拒绝默认就是 `deny`：调用不执行，结果里只有一条原因（工作区在哪、哪个参数/命令碰到了哪里、不要原样重试、需要就请用户放开路径）。越界字节本身永远不会进入上下文，**也不会弹出任何批准入口**——默认配置下没有 "允许这一次" 这个选项。

只有显式把 `onRefusal` 设成 `ask` 才把同一判定交回 harness 的审批流程（想留人工闸但不放开默认值时用）；判断本身出错时同理，`onError` 默认 `deny`。

## 配置

| 键 | 默认 | 含义 |
| --- | --- | --- |
| `enabled` | `true` | 关掉则整行不生效 |
| `onRefusal` | `deny` | 越界时怎么办：`deny` 直接拒（不给批准入口）；`ask` 交给 harness 的审批流程 |
| `modes` | `['read-only', 'workspace-write']` | 在哪些会话沙箱模式下生效；`danger-full-access` 默认不生效。空数组 = 所有模式都生效 |
| `root` | `''` | 固定工作区；空 = 跟随会话当前工作目录（随 `/cd` 与子代理各自变化） |
| `allowRoots` | `[系统临时目录]` | 工作区之外仍允许的根。默认含临时目录，因为 DSH 会把超长工具结果落到 `%TEMP%\dsh-spill-*` 并提示 agent 去读那个文件 |
| `shellTools` | `ops_bash`、`bash`、`pwsh`、`powershell`、`shell`、`ops_shell`、`terminal`、`cmd` | 视作命令行的工具名，后缀 `*` 表示前缀匹配 |
| `denyAt` | `0.6` | System One 概率达到多少就拒绝 |
| `reviewShell` | `true` | 命令是否都要问 System One；关掉则只做确定性路径检查 |
| `reviewUnclassified` | `false` | 不写路径的调用是否也问 System One |
| `provider` / `model` | `vllm-sr` / `vllm-sr/d3-ultra` | 决策模型 |
| `timeoutMs` | `8000` | 单次判断超时 |
| `onError` | `deny` | 判断本身出错（模型不可用、超时、解析失败）时：`deny`（默认，失败即拒）/ `ask` / `allow` |
| `cacheMs` | `300000` | 同一命令/同一调用的判断缓存时长 |
| `trace` | `''` | 非空则把每次判定追加成 JSONL，便于排查误杀 |

## 已知边界

- 只看"名字像路径"的参数。某个工具把路径塞进 `opaque`、`bundle`、`spec` 这类字段，确定性检查看不见它——这正是 `reviewUnclassified` 与 System One 那一层的用途。
- 命令扫描不是 shell：引号、变量展开、别名、`xargs`、脚本内部的内容都不解析；拿不准的命令落到 System One。
- 环境变量引用（`$HOME`、`%APPDATA%` 等）能识别但不阻断，交给模型判。
- 判定按"调用"粒度，不追踪一次执行过程中的 `cwd` 变化（`cd` 到工作区内的子目录不影响结论，爬出工作区的写法已直接拒）。
- 它拦的是**信息进入上下文**。要连进程级隔离一起要，仍应叠加 DSH 的 `workspace-write` 沙箱。
- 完全权限（`danger-full-access`）的会话默认不受此插件约束，这是有意的：那等于用户明确放弃了边界，插件再插手只会与用户的授权打架。要反过来强制约束，把 `modes` 设成 `['read-only', 'workspace-write', 'danger-full-access']`。
