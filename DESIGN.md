---
name: Workspace Only
description: 一本判决账——最近被拦下与转审批的调用逐行记账，读数退到右侧边注。
colors:
  paper: "#14161a"
  rule: "#282c34"
  rule-strong: "#343a44"
  ink: "#e9ebef"
  ink-muted: "#9aa2af"
  ink-faint: "#8a929f"
  system-violet: "#8b7cf6"
  deny-red: "#e2706b"
  ask-amber: "#d9a441"
  pass-green: "#5fd28a"
typography:
  title:
    fontSize: "17px"
    fontWeight: 600
    letterSpacing: "0.01em"
  eyebrow:
    fontSize: "10.5px"
    fontWeight: 400
    letterSpacing: "0.14em"
  body:
    fontSize: "12px"
  quiet:
    fontSize: "13.5px"
    fontWeight: 400
    letterSpacing: "0.02em"
  card-reading:
    fontSize: "14px"
    fontWeight: 500
  verdict:
    fontSize: "11.5px"
    letterSpacing: "0.04em"
  reading:
    fontSize: "26px"
    fontWeight: 500
    lineHeight: 1.15
    letterSpacing: "-0.01em"
    fontFeature: "tnum"
  data-mono:
    fontFamily: "ui-monospace, \"SF Mono\", Consolas, \"Cascadia Mono\", monospace"
    fontSize: "11.5px"
  clock:
    fontFamily: "ui-monospace, \"SF Mono\", Consolas, \"Cascadia Mono\", monospace"
    fontSize: "12px"
    fontFeature: "tnum"
rounded:
  sharp: "0px"
  dot: "50%"
spacing:
  hairline-gap: "9px"
  row-y: "13px"
  block-gap: "22px"
  page-x: "40px"
  page-y: "26px"
  ledger-margin: "56px"
components:
  page-header:
    textColor: "{colors.ink}"
    padding: "0 0 14px"
  ledger-row:
    textColor: "{colors.ink}"
    padding: "{spacing.row-y} 2px"
  ledger-row-deny:
    textColor: "{colors.deny-red}"
  ledger-row-ask:
    textColor: "{colors.ask-amber}"
  margin-reading:
    textColor: "{colors.ink}"
    typography: "{typography.reading}"
  section-label:
    textColor: "{colors.ink-faint}"
    typography: "{typography.eyebrow}"
  hairline:
    backgroundColor: "{colors.rule}"
    height: "1px"
  status-dot:
    backgroundColor: "{colors.pass-green}"
    rounded: "{rounded.dot}"
    size: "7px"
  quiet-state:
    textColor: "{colors.ink-muted}"
    padding: "30px 2px 22px"
  detail-card:
    textColor: "{colors.ink-muted}"
    padding: "2px 0 0"
---

# Design System: Workspace Only

## Overview

**Creative North Star: "The Verdict Ledger｜判决账簿"**

这是一本账，不是仪表盘。面板唯一的主体是「最近被挡下了什么」：每一条被拦截或转审批的调用占一行，时间、判决、检查类型、工具与判定细节从左到右排开；计数、模型健康与边界事实退进右侧 412px 的边注，只作旁证。任何「四张等权数字卡 + 两张条形图」的构图都与这本账的结构冲突——数字不占据页面，账行才占据页面。

纸面上只有两种笔触：墨与发丝线。近黑纸面 `#14161a` 上不出现卡片、圆角容器或阴影；分组靠 1px 线，层级靠留白与字号。页头只有一行：名称、一句只读说明、右侧的守卫状态。安静是常态——没有拦截时，账簿位置写一段成文的空账说明（几点起、检查了多少次、越界会记在哪里），而不是留白、插画或零值卡片，因为「它确实在看」本身就是要交付的事实。

面板不定义字体家族，也不定义主题分支：正文继承宿主 UI 无衬线，颜色优先取宿主暴露的 `--dsw-alias-*`，文件里写下的深色十六进制只是变量缺席时的回退。因此本系统按**深色单一世界**记录，不提供浅色变体；如果宿主换成浅色主题，`--dsw-alias-*` 会被替换成宿主的浅色值，那是宿主主题的映射，不是这里的第二套配色。整页零写入：没有按钮、链接、开关、抽屉或右键菜单，唯一的变化来自每 5 秒一次的只读快照。

**Key Characteristics:**

- 一条判定一行账：账簿吃掉剩余宽度，边注固定 412px，两者相距 56px。
- 近黑纸面 + 两级发丝线（`#282c34` / `#343a44`），无卡片、无阴影、无圆角容器。
- 26px 表格数字只出现在边注读数；等宽只给时间、路径、工具名与数字。
- 三种判决色各守一义：红=拦截与读数中断，琥珀=转审批，紫=System One 的保留位；绿只表示在运行/放行。
- 三种成文状态共用一套词：`正在读取统计…` 与 `读数中断`；首个快照到达前所有数字是 `—`。
- 零写入、零动画；账簿填满高度，页脚压到底。

## Colors

深色纸面上只有「三级墨 + 两级线 + 三种判决色」，没有第五种强调色。所有值都挂在 `.wso-root` 的局部变量上，优先读宿主主题，回退值如下。

### Primary

- **System One 紫** (`#8b7cf6`，`--wso-accent` ← `--dsw-alias-state-business-primary`)：语义上唯一属于 System One 的颜色。当前实现只声明了这个变量、没有把它画到任何元素上；System One 区块的标题仍是三级墨，判定词仍用红/琥珀。保留它，是为了以后区分「模型复核」与「路径判定」时不必再引入新色。

### Secondary

- **拦截红** (`#e2706b`，`--wso-deny` ← `--dsw-alias-state-danger-primary`)：账行的「拦截」二字、边注「已拦截」读数（大于 0 时）、模型失败次数、刷新失败提示行 `读数刷新失败，下面是最后一次成功快照：…`、以及失败状态点。
- **转审批琥珀** (`#d9a441`，`--wso-ask` ← `--dsw-alias-state-warning-primary`)：账行的「审批」二字与边注「转审批」读数（大于 0 时）。除这两处之外不出现。
- **运行绿** (`#5fd28a`，`--wso-ok` ← `--dsw-alias-state-success-primary`)：页头状态点（守卫在运行）与边界事实里「开」的值。它是「活着/放行」的记号，不是第三种判决。

### Neutral

- **账纸** (`#14161a`，`--wso-bg` ← `--dsw-alias-bg-layer-1`)：整页底色；插件详情卡把它改为透明，让宿主卡片承托。
- **发丝线** (`#282c34`，`--wso-line` ← `--dsw-alias-border-l1`)：账行之间的横线、账簿顶部线、边注内部分段线。
- **强线** (`#343a44`，`--wso-line-strong` ← `--dsw-alias-border-l2`)：页头下沿、边注左沿（1180px 以下变成上沿）。全页只有这两处用强线。
- **主墨** (`#e9ebef`，`--wso-text` ← `--dsw-alias-label-primary`)：页面标题、账行里的判定细节（`.wso-detail.lead`）、边注读数、空账标题。
- **次级墨** (`#9aa2af`，`--wso-muted` ← `--dsw-alias-label-secondary`)：工具名、检查类型、事实值、读数标签、账簿说明正文。
- **三级墨** (`#8a929f`，`--wso-faint` ← `--dsw-alias-label-tertiary`)：时间列、区块标签、账簿元信息、页脚、边注小注。三级墨在账纸上仍有 5.77:1 对比度，允许承载 11px 文本。

### Named Rules

**The One Red Rule.** 红色只允许出现在拦截判决词、拦截计数、失败/中断文案与其状态点上；标题、选中态、装饰线、品牌强调一律不得使用红色——出现第二处红色即判定违规。

**The Three Owners Rule.** 红=拦截，琥珀=转审批，紫=System One；一种颜色不得同时表达两种语义，也不得为「重要性」另借判决色。

**The Violet Reserve Rule.** 紫色是 System One 的保留色：除 System One 语义外任何元素不得使用紫色；当前版本它只作为变量存在、未上屏，新增落墨时不得同时改变红/琥珀的含义。

## Typography

**Display / Body / Label-Mono Fonts:** 没有 display 字号，也没有自定义无衬线——正文继承宿主 UI 字体（代码不声明 `font-family`）；等宽用 `ui-monospace, "SF Mono", Consolas, "Cascadia Mono", monospace`，只服务数据。字号阶梯很窄：17 → 13.5 → 12 → 11.5 → 11 → 10.5，唯一的跳跃是 26px 读数。

### Hierarchy

- **Title** (600, 17px, tracking +0.01em)：只有页头的「Workspace Only」。
- **Quiet Title** (400, 13.5px, tracking +0.02em)：空账/中断状态的一句话标题，如「还没有越界」「读数中断」。
- **Body** (400, 12px, line-height 1.7, 上限 58ch)：空账说明、事实行、状态行、元信息。
- **Verdict** (400, 11.5px, tracking +0.04em, nowrap)：账行的「拦截」「审批」；不设粗体、不加底色。
- **Eyebrow / Label** (400, 10.5px, tracking +0.14em, uppercase, 三级墨)：区块标题「最近的判定」「读数」「SYSTEM ONE 判定」「边界」。`uppercase` 只作用于拉丁字母，所以源码里的 `System One 判定` 渲染成 `SYSTEM ONE 判定`，中文保持不变。
- **Data Mono** (400, 11.5px)：工具名与判定细节；判定细节是账行里唯一用主墨的等宽文本（12px），因为它是这一行真正的证词。
- **Clock** (400, 12px, tabular-nums)：时间列 `HH:MM:SS`。
- **Reading** (500, 26px, line-height 1.15, tracking −0.01em, tabular-nums)：边注里的「已拦截 / 转审批」两个数字，只有这两个。

### Named Rules

**The Mono Custody Rule.** 等宽只托管四类内容：时间、路径、工具名、数字；散文、标题、状态文案、判决词一律用宿主无衬线——把「拦截」排成等宽即判定违规。

**The 26 Rule.** 26px 字号只允许出现在边注 `dl` 的 `dd` 读数上；账行、卡片、页头出现 26px 数字即判定违规，卡片读数上限是 14px。

## Layout

页面是「账簿 + 边注」的两栏，不是栅格系统：`.wso-root` 纵向排布、`padding: 26px 40px 18px`、`min-height: 100%`；页头一行之后，`.wso-body` 用 `grid-template-columns: minmax(0,1fr) 412px`、`gap: 56px`、`padding-top: 20px`、`flex: 1`。账簿内部是 `flex` 列：标题行 → 账行列表 → 页脚，页脚 `margin-top: auto`，所以行数少时页脚仍贴页面底部，中段留空。

账行是四列网格 `74px 46px 78px minmax(0,1fr)`、`gap: 12px`、基线对齐、`padding: 13px 2px`，底部 1px 发丝线；第一列时间、第二列判决、第三列检查类型、第四列「工具名 + 判定细节」。细节单行省略（`text-overflow: ellipsis`），完整值留在 `title` 属性里。账簿标题行左侧是 10.5px 标签「最近的判定」，右侧是 11px 元信息：`{n} 条 · 最多保留 {limit} 条 · 每 5 秒刷新`。页脚两端：左「`HH:MM` 起记录」，右「只记录被拦截与转审批的调用」。

边注 `gap: 22px`、`padding-left: 34px`、左沿 1px 强线；内部每个区块 `gap: 9px`，区块之间插 1px 发丝线；最后一个 `p` 用 `margin: auto 0 0` 把「上次刷新 HH:MM:SS」压到边注底部。

断点只有两个：**1180px** 时边注落到账簿下方——根内边距收成 `22px 26px 16px`，主体变单列 `gap: 26px`，边注改上沿强线、`padding: 20px 0 0`，内部分段线隐藏；**780px** 时账行从四列变三列 `64px 42px minmax(0,1fr)`，第四列 `.wso-what` 用 `grid-column: 2/-1` 落到第二行，判定细节允许 `overflow-wrap: anywhere`，页脚改纵向排列，页头允许换行且状态行独占一行。

### Named Rules

**The Margin Rule.** 边注宽度固定 412px、与账簿相距 56px；边注只放旁证（读数、模型、边界、刷新时间），任何「最近被挡了什么」的内容都必须留在账簿里。

**The Foot Pin Rule.** 账簿必须 `flex: 1` 且页脚 `margin-top: auto`：无论 0 条还是 200 条，记录起点都要贴在页面底部，页面中部允许留空。

**The One Line Header Rule.** 页头永远只有一行：名称、副题、状态；不得新增面包屑、工具栏、筛选器或第二行说明——状态要补充信息时，加在状态行内用「/」分隔。

## Elevation & Depth

平铺，无阴影。层级完全由留白、字号与 1px 线承担：页头下沿一条强线，边注一条强线，账行一条弱线。整个文件里唯一的 `box-shadow` 是 7px 状态点外面那圈 3px 光晕（`color-mix(in srgb, var(--wso-ok) 16%, transparent)`，失败时换成红色同款 16%），它标记「活着」，不是给容器增加深度。插件详情卡不自带背景与内边距，直接把内容铺在宿主卡片上。

**Shadow Vocabulary**

- `none`：所有容器、账行、边注、页头——默认且唯一允许的容器阴影。
- `0 0 0 3px color-mix(in srgb, <state> 16%, transparent)`：仅状态点（`.wso-dot`）的光晕；默认绿，失败红，加载态无光晕。

### Named Rules

**The Flat Paper Rule.** 除 7px 状态点的 3px 光晕外，任何元素不得声明 `box-shadow`；用阴影「抬起」卡片即判定违规。

**The Halo Exception Rule.** 光晕只属于状态点，且只允许 16% 混色、3px 扩散；不得放大成焦点环、不得套在按钮或账行上。

## Shapes

零圆角的纸面。所有容器、账行、边注、页头都是直角；唯一的圆形是 7px 状态点（`border-radius: 50%`），唯一的分隔形态是 1px 直线。没有裁剪、没有斜切、没有装饰性描边；文本溢出用省略号（账行细节、事实值）或 `anywhere` 断行（780px 以下），不用渐变遮罩。

### Named Rules

**The Zero Radius Rule.** 圆角只允许 `0` 与状态点的 `50%`；出现 2px、4px、8px 或「胶囊」形即判定违规，包括按钮式元素——本面本来就没有按钮。

## Components

**Page Header.** 单行、基线对齐、`gap: 16px`、下沿 1px 强线、`padding-bottom: 14px`。左侧 17px/600 标题「Workspace Only」，紧跟 12px 三级墨副题「工作区边界守卫 · 只读统计」；右侧状态组用 `margin-left: auto` 顶到最右。

**Status.** 7px 圆点 + 12px 次级墨文案，`gap: 9px`。三态：加载（灰点、无光晕、`正在读取统计…`）、运行（绿点 + 3px 16% 光晕、`守卫在运行`，随后 `已连续 47 分`、`/`、`工作区模式`）、失败（红点 + 红晕、`读数中断`）。加载与失败时不显示时长与模式。

**Section Label.** 10.5px、tracking +0.14em、uppercase、三级墨，无下划线、无计数。它就是区块标题，不要再加大号标题。

**Ledger.** 账簿 = 标题行 + 账行列表 + 页脚。0 条时列表换成 `.wso-quiet`：`border-top: 1px`、`padding: 30px 2px 22px`、内容顶部对齐（不垂直居中）、`flex: 1`；标题 13.5px 主墨，正文 12px 次级墨、行高 1.7、`max-width: 58ch`。

**Ledger Row.** 四列基线网格，`padding: 13px 2px`，`border-bottom: 1px` 弱线。时间 12px 等宽三级墨；判决 11.5px、`拦截` 红 / `审批` 琥珀、`letter-spacing: .04em`；检查类型 12px 次级墨（`路径越界` / `命令越界` / `System One` / `检查失败`）；工具名 11.5px 等宽次级墨，缺省写 `—`；判定细节 11.5–12px 等宽主墨、单行省略、`title` 保留全文。行不可点击，因此没有 hover、focus 或选中态——不要为它补交互态。

**Quiet State（三态合一）.** 加载、空账、失败共用同一块版位与同一套词汇：加载只写 `正在读取统计…`；空账写标题「还没有越界」+「`HH:MM` 起，1,284 次工具调用全部落在工作区之内。」+「越界的调用会逐条记在这里，连同它当时想去的路径。」；失败写标题「读数中断」+「无法读取统计快照（503 Service Unavailable）。守卫照常拦截调用，只是这一页暂时看不到。」。三种状态都不加插图、按钮或骨架屏。快照未到（加载/中断）时边注只保留读数（两个 `—`），不渲染 System One、边界与页脚，避免出现只有标题的空壳；空账有快照，边注照常完整。

**Readings.** `dl` 两列 `1fr auto`、`row-gap: 8px`：`dt` 12px 次级墨，`dd` 26px/500 tabular 主墨，拦截数 > 0 转红、审批数 > 0 转琥珀，等于 0 时保持主墨。读数列下方一行 11.5px 三级墨小结：`检查 1,284 次 · 放行 1,276 次`，数字用 500 字重、次级墨。

**Model.** 标题「SYSTEM ONE 判定」；正文两行 11.5px：`42 次模型调用 / 31 次命中缓存 / 0 次失败`（失败数 > 0 时仅该数字转红），`拦截阈值 0.70 / vllm-sr · Qwen3-4B-Instruct`；可选第三行 11px 小注解释缓存覆盖。分隔符是三级墨的 ` / `，不画图标。

**Boundary.** 7 行 `dl`，两列 `auto 1fr`、`gap: 6px 14px`、12px：默认判定（直接拒绝/转审批）、工作区（等宽、单行省略、悬停见全路径）、附加根（`0 个`）、超时 / 缓存（`6 秒 / 5 分`）、shell 复核、未分类复核、Trace。值右对齐、次级墨。注意：`dd.on`（绿）与 `dd.off`（三级墨）两条样式已写好但尚未接线，「开 / 关」目前以次级墨呈现——补线时只允许套这两条既有样式。

**Ledger Foot.** 11px 三级墨、两端对齐、`padding-top: 12px`；左「19:35 起记录」，右「只记录被拦截与转审批的调用」。无快照时左侧换成状态词（`正在读取统计…` / `读数中断`）。

**Alert Line.** 有旧快照但刷新失败时，页头下追加一行 12px 红字、`padding-top: 9px`：`读数刷新失败，下面是最后一次成功快照：{error}`。它不替换账簿内容，只在账簿上方作一句声明。

**Plugin Detail Card.** 与整页同一套语法压到三行：顶部一行 11.5px 三级墨读数 `拦截 5 · 审批 3 · 检查 1,284 · 模型 42`，数字 14px/500 主墨，拦截/审批 > 0 时转红/琥珀；行网格收窄为 `58px 40px 68px minmax(0,1fr)`、`padding: 10px 2px`、`gap: 10px`，最多 3 条；页脚 11px 三级墨「完整账簿：左侧边栏「Workspace Only」。」。紧凑根容器 `padding: 0`、背景透明、`min-height: auto`，`.wso-card` 只留 2px 顶距，不复用整页的 26/40 内边距。

**Rail Icon.** 18px 盾形 + 对勾，`viewBox 0 0 24 24`、`stroke: currentColor`、`stroke-width: 1.7`、圆头圆角、`aria-hidden`；颜色跟随宿主侧栏条目，不单独上色。

### Named Rules

**The Three Composed States Rule.** 加载、空、失败必须共用 `.wso-quiet` 版位与同一套词：无快照只写 `正在读取统计…`，读取失败只写 `读数中断`，首帧之前数字一律 `—`；出现「加载中 / 出错了 / 暂无数据 / 0」等第二套说法即判定违规。

**The Same Grammar Rule.** 插件详情卡只能复用账行组件与本节的词表，列宽与内边距按卡片收窄（58/40/68、10px），不得为卡片另写一套列表或另一套判决措辞。

## Do's and Don'ts

### Do:

- **Do** 让账簿占 `1fr`、边注固定 `412px`、间距 `56px`；新增内容先判断它属于账行还是旁证。
- **Do** 用 `#282c34` 的 1px 线分行，用 `#343a44` 只画页头下沿与边注边界。
- **Do** 给所有数字加 `font-variant-numeric: tabular-nums`，让 26px 读数只出现在边注 `dd`。
- **Do** 复用三态词表：无快照 `正在读取统计…`、失败 `读数中断`、首帧前 `—`。
- **Do** 在 780px 以下把 `.wso-what` 落到第二行（`grid-column: 2/-1`），并允许判定细节 `overflow-wrap: anywhere`。
- **Do** 保持页头一行；状态用 7px 圆点 + 文案，不新增图标或徽标。
- **Do** 让账簿 `flex: 1`、页脚 `margin-top: auto`，把「起记录」压到页面底部。
- **Do** 把完整路径留在 `title` 属性里，视觉上只给一行省略号。

### Don't:

- **Don't** 引入等权数字卡、进度条、条形图或饼图；快照里的 `byReason`、`byTool`、`topReason`/`topTool` 目前不渲染，不要把它们画成图表。
- **Don't** 给容器加圆角、阴影或背景色块；圆角只有状态点的 `50%`。
- **Don't** 用红色做强调、标题或选中态；红只等于拦截与读数中断。
- **Don't** 在首个快照到达前显示 `0`；读数与事实都用 `—`，只有账簿元信息允许显示条目数。
- **Don't** 用等宽排散文；等宽只给时间、路径、工具名、数字。
- **Don't** 增加按钮、链接、开关、折叠或右键操作；面板严格只读。
- **Don't** 加过渡、动画或骨架屏闪烁；唯一的节奏是 5 秒轮询，窗口隐藏时停止。
- **Don't** 写浅色主题分支或第二套配色；深色是唯一世界，宿主变量替换除外。
- **Don't** 为状态另造词（「加载中」「出错了」「暂无数据」），也不要为安静状态加插画。
