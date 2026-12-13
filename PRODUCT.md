# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

在本机运行 DSH（DeepSeek Harness）桌面应用的操作者。他让 Agent 在自己的代码仓库里跑长任务，既要求它能读写当前工作区，也要求它绝不顺手读取工作区之外的文件、执行越界的命令或把外部信息带进对话。读者是这台机器的负责人：一个人，坐在自己的桌前，任务在后台跑，他隔一段时间扫一眼。

## Product Purpose

`dsh-workspace-only` 是 DSH 的一个守卫插件：它拦截每一次工具调用，判定目标是否落在会话工作区之内，越界的调用按配置直接拒绝或转人工审批；工作区内的只读访问、以及落在 `allowRoots` 里的路径放行。它同时通过 System One（decision 模型）复核无法靠路径判断的调用。插件附带一个只读面板，把这些判定变成可核对的数字与流水。成功的样子：操作者能在几秒内确认边界仍在工作、看清最近被挡下的到底是什么，而不需要读日志或翻会话记录。

## Positioning

它不靠"策略文档"约束 Agent，而是在工具执行前做一次真实判定，并且把这次判定本身记录下来。与单纯的沙箱白名单不同，它对每一条越界都有可追溯的判定原因、工具名与调用细节，还能用一个小模型复核语义层面的越界。面板是这套机制的观察窗，不是配置器。

## Operating Context

- 宿主是 DSH 桌面应用的 Web GUI：左侧栏一排图标，点开后主区显示整页面板；同一个包的插件详情页里另有一张汇总卡。
- 数据来自 Host 半部分每 5 秒刷新的只读快照 `/workspace-only/stats.json`；面板不写任何状态，也不触发判定。
- 操作者是"瞄一眼"的节奏：工作间隙扫视，偶尔停下来读某一条被拦截的调用，然后回到任务。
- 判定发生在后台的每一次工具调用上，面板通常安静：绝大多数时间没有任何拦截。

## Capabilities and Constraints

- 计数：被检查的调用、放行、已拦截、转审批；System One 的模型调用、缓存命中、失败、拦截阈值。
- 分布：按检查类型（路径越界 / 命令越界 / System One / 检查失败）的拦截来源，以及最常被检查的工具排行。
- 流水：最近最多 200 条判定，含时间、决定（拦截 / 审批）、检查类型、工具名、判定细节。
- 配置元信息：默认判定方式、工作区根、附加根数量、超时与缓存、System One 复核开关、Trace 开关。
- 技术约束：只能使用宿主暴露的 Client 半部分能力（React、文件内样式、`--dsw-alias-*` 主题变量）；不得依赖宿主的构建产物或私有组件；不得改写主区以外的应用外壳；样式与逻辑全部收在 `client.js` 内。
- 面板严格只读；刷新节奏沿用 5 秒，窗口隐藏时不轮询。

## Evidence on Hand

- 真实快照形状：`src/stats.js` 的 `snapshot()`（`counters`、`byReason`、`byTool`、`topReasons`、`topTools`、`recent`、`recentLimit`、`meta`、`uptimeMs`、`startedAt`）。
- 真实判定条目：`{ at, decision: 'deny'|'ask', kind: 'path'|'command'|'system-one'|'error', tool, detail }`。
- 现有界面：`client.js`（判定账簿 + 窄边注：左栏流水为主，右栏读数 / System One / 边界事实为注；空、读取中、失败均为成文状态）。
- 测试与文档：`test/host.test.mjs`、`test/ui.test.mjs`、`test/client.smoke.mjs`、`README.md`。

## Product Principles

1. 先回答"最近挡了什么"，再回答"挡得够不够"，最后才是配置细节。
2. 安静是常态：没有拦截时，面板也要能让人确认"它确实在看着"，而不是显示一片空。
3. 每个数字都能落到具体的一条判定上，不做无法追溯的汇总。
4. 只读、克制、不打断：它是观察窗，不是第二个控制台。
