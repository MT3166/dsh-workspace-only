# dsh-workspace-only

给 DeepSeek Harness 加一道**读**的边界：任何工具调用，只要会读到工作区以外的文件或信息，就不执行。

DSH 的 `workspace-write` 沙箱只约束写；`danger-full-access` 什么都不拦。这个插件在 `tools/pre-execute`
里对每次调用判一次作用范围，越界即拒，并且拒绝的理由里不含越界的内容本身。**默认不给批准入口**：
判定只有 `deny` 一种结果，模型不可用时也是拒绝（`onRefusal` / `onError` 都能改成 `ask` 换回审批流程）。

## 判定

先看会话的模式：只有 `modes` 列出的沙箱模式（默认 `read-only`、`workspace-write`）才生效；
用户把会话放开到 `danger-full-access`（完全权限）时这一行完全不介入，退回受限模式即恢复。

| 层 | 做什么 | 代价 |
| --- | --- | --- |
| 路径 | 参数里名字像路径的值（`file_path`/`path`/`sourcePaths`/`output_directory`/`files[].path` …）按工具的方式解析（相对工作目录、`~`、符号链接真实落点、大小写折叠），落点越界即拒 | 毫秒级，无模型 |
| 命令行 | shell 工具的命令串里扫出 `C:\x`、`\\share\x`、`~/x`、`/etc`、`../x`；出现 `cd ..` 这类爬出工作目录的写法也拒 | 毫秒级，无模型 |
| System One | 路径都说得清的命令，以及（可选）不写路径的调用，交给 `vllm-sr/d3-ultra` 判"会不会读到工作区外"，概率 ≥ `denyAt` 即拒 | 一次廉价模型调用，按命令缓存 |

决策模型经 harness 自己的 `llm` 服务调用（`provider: 'vllm-sr'`, `model: 'vllm-sr/d3-ultra'`），
复用 System Two 的路由与凭据，不需要第二个 endpoint 或 key。

## 结构

```text
index.js            tools/pre-execute 拦截、配置默认值、deny/ask 载荷
src/scope.js        路径解析与越界判定（landing/escapeOf/pathCandidates）
src/command.js      命令行里的路径、环境变量、cd .. 提取
src/decide.js       System One 一问一答：ctx.llm.stream + JSON 解析 + 缓存 + 超时
src/stats.js        面板读的计数快照（只读，随插件生命周期重置）
client.js           左侧边栏面板 + 插件详情页卡片（dsh.client，纯 React.createElement）
locale/{en,zh}.json 插件列表里的标题/描述/详情入口
docs/DETAIL.md      详情页
cordis.patch.yml    bundle 安装时声道进 profile 的那一行
test/               node:test，纯本地，不联网
```

## 启用

作为 bundle 装进当前 profile（本机为 `desktop`），从 npm 拉取：

```text
plugin_manager install_bundle target=dsh-workspace-only@0.2.0
```

本地开发时改指目录：

```text
plugin_manager install_bundle target=D:\XMT\99_Codebase\github\dsh-workspace-only
```

装完 `cordis.patch.yml` 会在 profile 里插一行 `id: workspace-only`；host 侧改动重启 DSH 生效。
只想试不落盘，可先跑测试：

```bash
node --test test/          # 48 项，含符号链接、allowRoots、onRefusal: ask、模型失败回退
node --check index.js
```

## 配置

在 profile 的 `cordis.patch.yml` 里覆盖同名行的 `config:`，例如：

```yaml
- id: workspace-only
  name: 'dsh-workspace-only'
  config:
    onRefusal: deny
    modes: [read-only, workspace-write]
    allowRoots: []
    reviewUnclassified: true
    denyAt: 0.5
    trace: C:\Users\honor\.dsh\workspace-only-trace.jsonl
```

全部键与取值见 [docs/DETAIL.md](docs/DETAIL.md)。

## 统计面板

两处入口，读同一份数字：

- **左侧边栏**「Workspace Only」（面板列表里的一个图标，`sidebar.panellist` → `main`）——完整的判定账簿：
  左栏按时间倒序列出被拦截与转审批的调用（时间、判定、来源、工具与越界原因），顶端一行给出
  「守卫在运行 / 已连续多久 / 工作区模式」；右栏边注自上而下是读数（已拦截、转审批，检查与放行退成一行小字）、
  System One 判定（模型调用 / 缓存 / 失败 / 阈值 / 模型 / 缓存占比）、边界事实（默认判定、工作区、附加根、
  超时、缓存、复核开关、trace 开关）。面板只读数，不改判定；空、读取中、读取失败都有成文的状态，不拿 0 冒充数据。
- **设置 → 插件 → `dsh-workspace-only` 详情页** 里的一节「Workspace Only」——同一本账簿压成三行摘要加最近 6 条，
  并指回侧边栏。

两处都每 5 秒轮询一次，窗口隐藏时不请求、回到前台立即刷新。计数只存在 Host 半（`src/stats.js`），
页面通过插件自己的只读路由读快照：`/workspace-only/stats.json`。该路由只回答这一份计数；桌面版里它只接受
应用自身的页面请求（外部 `curl` 会得到 `403 Browser access is disabled`），所以核对数字请看面板。

`allowed = 调用总数 − 已拦截 − 转审批`，三项之和恒等于总数。改 Host 半（`index.js`、`src/`）需要重启 DSH，
只改 `client.js` 刷新页面即可。

## 与 @vllm-sr/dsh 的关系

插件形状（`tools/pre-execute`、`deny`/`ask` 载荷、`workingDirectory` 取工作区、bundle manifest）沿用
`@vllm-sr/dsh` 的做法；区别是判定目标从"这次动作危不危险"换成"这次动作读不读得到工作区外"，并且
先用确定性路径检查挡掉绝大多数情况，只把说不清的交给决策模型——越界读取因此不是概率事件。

## 已知边界

- 只认"名字像路径"的参数；路径藏在 `bundle`、`opaque` 这类字段里时确定性检查看不见，需 `reviewUnclassified`。
- 命令扫描不是 shell：引号、变量、别名、脚本内部不解析，拿不准的落到 System One。
- 环境变量能识别但不阻断（交给模型判）。
- 拦的是信息进入上下文；要进程级隔离仍需叠加 `workspace-write` 沙箱。

## License

MIT © 2026 MT3166
