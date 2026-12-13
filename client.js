// client.js — the browser half of dsh-workspace-only: a verdict ledger for the workspace guard, mounted as a page
// behind the left rail's shield and as a compact recap on the plugin's own detail page.
//
// The ledger is the surface: the most recent blocked or escalated calls, one entry per line, with the readings and the
// boundary facts kept in a wide margin beside it. Nothing here decides anything — the Host half does, and this reads the
// one snapshot it serves at STATS_PATH.
//
// This file is a classic script wrapped for the app's module loader, not an ES module: the loader hands the factory a
// `require` for the shared module table (`react`) and takes back `{ inject, apply }`.

window.__ModuleLoader__.load({
  id: 'dsh-workspace-only',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useState } = React

    /** Where the Client half reads the snapshot; the Host half uses the same literal. */
    const STATS_PATH = '/workspace-only/stats.json'
    const REFRESH_MS = 5000
    const PACKAGE = 'dsh-workspace-only'
    const RECENT_LIMIT_FALLBACK = 200
    const CARD_ROWS = 3

    const KIND_LABEL = {
      path: '路径越界',
      command: '命令越界',
      'system-one': 'System One',
      error: '检查失败',
    }

    /** The one place every panel gets its numbers from; `null` means "not answered yet". */
    function useStats() {
      const [state, setState] = useState({ data: null, error: null })

      useEffect(() => {
        let alive = true
        let timer = null

        const load = async () => {
          try {
            const response = await fetch(STATS_PATH, { headers: { accept: 'application/json' } })
            if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
            const data = await response.json()
            if (alive) setState({ data, error: null })
          } catch (error) {
            if (alive) {
              setState(previous => ({
                data: previous.data,
                error: error instanceof Error ? error.message : String(error),
              }))
            }
          }
        }

        const schedule = () => {
          timer = setTimeout(() => {
            void load()
            schedule()
          }, REFRESH_MS)
        }

        // A hidden window has nobody reading the numbers; it refreshes again on the first frame back.
        const onVisibility = () => {
          if (document.visibilityState === 'visible') void load()
        }

        void load()
        schedule()
        document.addEventListener('visibilitychange', onVisibility)
        return () => {
          alive = false
          if (timer) clearTimeout(timer)
          document.removeEventListener('visibilitychange', onVisibility)
        }
      }, [])

      return state
    }

    const STYLES = `
      .wso-host { display:flex; flex-direction:column; min-height:100%; }
      .wso-host.wso-compact { min-height:0; }
      .wso-inner { display:contents; }
      .wso-root {
        --wso-bg: var(--dsw-alias-bg-layer-1, #14161a);
        --wso-line: var(--dsw-alias-border-l1, #282c34);
        --wso-line-strong: var(--dsw-alias-border-l2, #343a44);
        --wso-text: var(--dsw-alias-label-primary, #e9ebef);
        --wso-muted: var(--dsw-alias-label-secondary, #9aa2af);
        --wso-faint: var(--dsw-alias-label-tertiary, #8a929f);
        --wso-accent: var(--dsw-alias-state-business-primary, #8b7cf6);
        --wso-deny: var(--dsw-alias-state-danger-primary, #e2706b);
        --wso-ask: var(--dsw-alias-state-warning-primary, #d9a441);
        --wso-ok: var(--dsw-alias-state-success-primary, #5fd28a);
        --wso-mono: var(--dsw-font-mono, ui-monospace, "SF Mono", Consolas, "Cascadia Mono", monospace);
        display:flex; flex-direction:column; gap:0; padding:26px 40px 18px; min-height:100%; box-sizing:border-box;
        background:var(--wso-bg); color:var(--wso-text);
      }
      /* header */
      .wso-head { display:flex; align-items:baseline; gap:16px; padding-bottom:14px; border-bottom:1px solid var(--wso-line-strong); }
      .wso-title { font-size:17px; font-weight:600; letter-spacing:.01em; }
      .wso-sub { margin:0; font-size:12px; color:var(--wso-faint); }
      .wso-status { margin-left:auto; display:flex; align-items:center; gap:9px; font-size:12px; color:var(--wso-muted); }
      .wso-dot { width:7px; height:7px; border-radius:50%; background:var(--wso-ok); box-shadow:0 0 0 3px color-mix(in srgb, var(--wso-ok) 16%, transparent); flex:none; }
      .wso-dot.idle { background:var(--wso-faint); box-shadow:none; }
      .wso-dot.err { background:var(--wso-deny); box-shadow:0 0 0 3px color-mix(in srgb, var(--wso-deny) 16%, transparent); }
      .wso-sep { color:var(--wso-faint); padding:0 2px; }
      .wso-alert { margin:0; padding:9px 0 0; font-size:12px; color:var(--wso-deny); }
      /* body: ledger + wide margin */
      .wso-body { display:grid; grid-template-columns:minmax(0,1fr) 412px; gap:56px; padding-top:20px; flex:1; align-items:stretch; }
      .wso-label { font-size:10.5px; letter-spacing:.14em; text-transform:uppercase; color:var(--wso-faint); }
      /* ledger */
      .wso-ledger { min-width:0; display:flex; flex-direction:column; }
      .wso-ledger-head { display:flex; align-items:baseline; justify-content:space-between; gap:16px; padding-bottom:9px; }
      .wso-meta { font-size:11px; color:var(--wso-faint); font-variant-numeric:tabular-nums; white-space:nowrap; }
      .wso-rows { list-style:none; margin:0; padding:0; border-top:1px solid var(--wso-line); }
      .wso-row {
        display:grid; grid-template-columns:74px 46px 78px minmax(0,1fr); align-items:baseline; gap:12px;
        padding:13px 2px; border-bottom:1px solid var(--wso-line);
      }
      .wso-time { font-family:var(--wso-mono); font-size:12px; color:var(--wso-faint); font-variant-numeric:tabular-nums; }
      .wso-verdict { font-size:11.5px; letter-spacing:.04em; white-space:nowrap; }
      .wso-verdict.deny { color:var(--wso-deny); }
      .wso-verdict.ask { color:var(--wso-ask); }
      .wso-kind { font-size:12px; color:var(--wso-muted); white-space:nowrap; }
      .wso-what { display:flex; align-items:baseline; gap:10px; min-width:0; }
      .wso-tool { font-family:var(--wso-mono); font-size:11.5px; color:var(--wso-muted); flex:none; }
      .wso-detail { font-family:var(--wso-mono); font-size:11.5px; color:var(--wso-faint); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; min-width:0; }
      .wso-detail.lead { color:var(--wso-text); font-size:12px; }
      .wso-ledger-foot { display:flex; justify-content:space-between; gap:16px; padding-top:12px; margin-top:auto; font-size:11px; color:var(--wso-faint); }
      /* quiet ledger: no verdicts yet */
      .wso-quiet { border-top:1px solid var(--wso-line); padding:30px 2px 22px; display:flex; flex-direction:column; gap:8px; flex:1; }
      .wso-quiet-title { margin:0; font-size:13.5px; color:var(--wso-text); letter-spacing:.02em; }
      .wso-quiet-line { margin:0; font-size:12px; color:var(--wso-muted); line-height:1.7; max-width:58ch; }
      /* margin */
      .wso-margin { display:flex; flex-direction:column; gap:22px; border-left:1px solid var(--wso-line-strong); padding-left:34px; min-width:0; }
      .wso-block { display:flex; flex-direction:column; gap:9px; min-width:0; }
      .wso-block h2 { margin:0; }
      .wso-readings { display:grid; grid-template-columns:1fr auto; row-gap:8px; margin:0; align-items:baseline; }
      .wso-readings dt { font-size:12px; color:var(--wso-muted); }
      .wso-readings dd { margin:0; font-size:26px; font-weight:500; font-variant-numeric:tabular-nums; letter-spacing:-.01em; line-height:1.15; }
      .wso-readings dd.deny { color:var(--wso-deny); }
      .wso-readings dd.ask { color:var(--wso-ask); }
      .wso-runline { margin:0; font-size:11.5px; color:var(--wso-faint); font-variant-numeric:tabular-nums; }
      .wso-runline b { font-weight:500; color:var(--wso-muted); }
      .wso-rule { height:1px; background:var(--wso-line); margin:0; }
      .wso-facts { display:grid; grid-template-columns:auto 1fr; gap:6px 14px; margin:0; font-size:12px; }
      .wso-facts dt { color:var(--wso-faint); }
      .wso-facts dd { margin:0; color:var(--wso-muted); text-align:right; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .wso-facts dd.on { color:var(--wso-ok); }
      .wso-facts dd.off { color:var(--wso-faint); }
      .wso-mono { font-family:var(--wso-mono); font-variant-numeric:tabular-nums; }
      .wso-note { margin:auto 0 0; font-size:11px; color:var(--wso-faint); line-height:1.65; }
      /* plugin detail card: the same grammar, three rows deep */
      .wso-card { display:flex; flex-direction:column; gap:0; padding:2px 0 0; }
      .wso-card-readings { display:flex; align-items:baseline; gap:22px; font-size:11.5px; color:var(--wso-faint); font-variant-numeric:tabular-nums; }
      .wso-card-readings b { font-weight:500; font-size:14px; color:var(--wso-text); }
      .wso-card-readings b.deny { color:var(--wso-deny); }
      .wso-card-readings b.ask { color:var(--wso-ask); }
      .wso-card .wso-rows { margin-top:10px; }
      .wso-card .wso-row { grid-template-columns:58px 40px 68px minmax(0,1fr); padding:10px 2px; gap:10px; }
      .wso-card-foot { padding-top:10px; font-size:11px; color:var(--wso-faint); }
      /* responsive: the margin drops under the ledger, then the row stacks */
      @media (max-width: 1180px) {
        .wso-root { padding:22px 26px 16px; }
        .wso-body { grid-template-columns:minmax(0,1fr); gap:26px; }
        .wso-margin { border-left:0; border-top:1px solid var(--wso-line-strong); padding-left:0; padding-top:20px; display:grid; grid-template-columns:minmax(0,1fr); gap:22px; }
        .wso-rule { display:none; }
      }
      @media (max-width: 780px) {
        .wso-root { padding:18px 16px 14px; }
        .wso-head { flex-wrap:wrap; gap:8px 14px; }
        .wso-status { margin-left:0; width:100%; }
        .wso-row { grid-template-columns:64px 42px minmax(0,1fr); row-gap:4px; }
        .wso-what { grid-column:2/-1; }
        .wso-detail { white-space:normal; overflow-wrap:anywhere; }
        .wso-ledger-foot { flex-direction:column; gap:4px; }
      }
      @media (prefers-reduced-motion: reduce) { .wso-root * { transition:none !important; animation:none !important; } }
    `

    function label(key) {
      return KIND_LABEL[key] || key
    }

    function clock(at) {
      const date = new Date(at)
      return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`
    }

    function shortClock(at) {
      const date = new Date(at)
      return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
    }

    function liveValue(data, value) {
      return data ? String(value) : '—'
    }

    function uptime(ms) {
      const seconds = Math.max(0, Math.floor((ms || 0) / 1000))
      const minutes = Math.floor(seconds / 60)
      if (seconds < 60) return '刚刚'
      if (minutes < 60) return seconds % 60 === 0 ? `${minutes} 分` : `${minutes} 分 ${seconds % 60} 秒`
      return `${Math.floor(minutes / 60)} 时 ${minutes % 60} 分`
    }

    /** `counters` arrives as a plain object; a missing number means the Host has not recorded that kind yet. */
    function count(counters, key) {
      const value = counters?.[key]
      return typeof value === 'number' && Number.isFinite(value) ? value : 0
    }

    const MODE_LABEL = { workspace: '工作区模式', all: '全部模式', off: '未启用' }

    function modeLine(meta) {
      const armed = Array.isArray(meta?.modes) ? meta.modes : []
      if (armed.length > 0) return armed.join(' / ')
      return MODE_LABEL[meta?.mode] || (meta?.mode ? String(meta.mode) : '工作区模式')
    }

    function span(ms) {
      if (ms == null || !Number.isFinite(Number(ms))) return '—'
      const value = Number(ms)
      if (value < 1000) return `${value} ms`
      if (value < 60000) return `${Math.round(value / 1000)} 秒`
      return `${Math.round(value / 60000)} 分`
    }

    function timed(meta) {
      const timeout = span(meta?.timeoutMs)
      const cache = span(meta?.cacheMs)
      if (timeout === '—' && cache === '—') return '—'
      return `${timeout} / ${cache}`
    }

    function Status({ data, error }) {
      const tone = error ? 'err' : data ? '' : 'idle'
      return h(
        'div',
        { className: 'wso-status' },
        h('span', { className: `wso-dot ${tone}` }),
        h('span', null, error ? '读数中断' : data ? '守卫在运行' : '正在读取统计…'),
        data ? h('span', null, `已连续 ${uptime(data.uptimeMs)}`) : null,
        data ? h('span', { className: 'wso-sep' }, '/') : null,
        data ? h('span', null, modeLine(data.meta)) : null,
      )
    }

    function Head({ data, error }) {
      return h(
        'header',
        { className: 'wso-head' },
        h('div', { className: 'wso-title' }, 'Workspace Only'),
        h('p', { className: 'wso-sub' }, '工作区边界守卫 · 只读统计'),
        h(Status, { data, error }),
      )
    }

    function Row({ row }) {
      const ask = row.decision === 'ask'
      return h(
        'li',
        { className: 'wso-row' },
        h('span', { className: 'wso-time' }, clock(row.at)),
        h('span', { className: `wso-verdict ${ask ? 'ask' : 'deny'}` }, ask ? '审批' : '拦截'),
        h('span', { className: 'wso-kind' }, label(row.kind)),
        h(
          'span',
          { className: 'wso-what' },
          h('span', { className: 'wso-tool' }, row.tool || '—'),
          h('span', { className: 'wso-detail lead', title: row.detail || '' }, row.detail || '—'),
        ),
      )
    }

    function Ledger({ data, rows, limit, error }) {
      const total = rows.length
      const body = !data
        ? h(
            'div',
            { className: 'wso-quiet' },
            error
              ? h('p', { className: 'wso-quiet-title' }, '读数中断')
              : h('p', { className: 'wso-quiet-line' }, '正在读取统计…'),
            error ? h('p', { className: 'wso-quiet-line' }, `无法读取统计快照（${error}）。守卫照常拦截调用，只是这一页暂时看不到。`) : null,
          )
        : total > 0
          ? h('ol', { className: 'wso-rows' }, rows.map((row, index) => h(Row, { row, key: `${row.at}-${index}` })))
          : h(
              'div',
              { className: 'wso-quiet' },
              h('p', { className: 'wso-quiet-title' }, '还没有越界'),
              h(
                'p',
                { className: 'wso-quiet-line' },
                `${shortClock(data.startedAt)} 起，${count(data.counters, 'calls').toLocaleString('zh-CN')} 次工具调用全部落在工作区之内。`,
              ),
              h('p', { className: 'wso-quiet-line' }, '越界的调用会逐条记在这里，连同它当时想去的路径。'),
            )
      return h(
        'section',
        { className: 'wso-ledger' },
        h(
          'div',
          { className: 'wso-ledger-head' },
          h('span', { className: 'wso-label' }, '最近的判定'),
          h('span', { className: 'wso-meta' }, `${total} 条 · 最多保留 ${limit} 条 · 每 5 秒刷新`),
        ),
        body,
        data
          ? h(
              'div',
              { className: 'wso-ledger-foot' },
              h('span', null, `${shortClock(data.startedAt)} 起记录`),
              h('span', null, '只记录被拦截与转审批的调用'),
            )
          : null,
      )
    }

    function Readings({ counters, live }) {
      const blocked = count(counters, 'blocked')
      const asked = count(counters, 'asked')
      const calls = count(counters, 'calls')
      const allowed = count(counters, 'allowed')
      return h(
        'div',
        { className: 'wso-block' },
        h('h2', { className: 'wso-label' }, '读数'),
        h(
          'dl',
          { className: 'wso-readings' },
          h('dt', null, '已拦截'),
          h('dd', { className: live && blocked > 0 ? 'deny' : '' }, live ? String(blocked) : '—'),
          h('dt', null, '转审批'),
          h('dd', { className: live && asked > 0 ? 'ask' : '' }, live ? String(asked) : '—'),
        ),
        live
          ? h(
              'p',
              { className: 'wso-runline' },
              '检查 ',
              h('b', null, calls.toLocaleString('zh-CN')),
              ' 次 · 放行 ',
              h('b', null, allowed.toLocaleString('zh-CN')),
              ' 次',
            )
          : null,
      )
    }

    function Model({ counters, meta, live }) {
      const calls = count(counters, 'modelCalls')
      const cached = count(counters, 'modelCached')
      const failures = count(counters, 'modelFailures')
      const share = calls > 0 ? Math.round((cached / calls) * 100) : null
      if (!live) {
        return h(
          'div',
          { className: 'wso-block' },
          h('h2', { className: 'wso-label' }, 'System One 判定'),
        )
      }
      return h(
        'div',
        { className: 'wso-block' },
        h('h2', { className: 'wso-label' }, 'System One 判定'),
        h(
          'p',
          { className: 'wso-runline' },
          h('b', null, String(calls)),
          ' 次模型调用',
          h('span', { className: 'wso-sep' }, ' / '),
          h('b', null, String(cached)),
          ' 次命中缓存',
          h('span', { className: 'wso-sep' }, ' / '),
          h('b', { style: failures > 0 ? { color: 'var(--wso-deny)' } : null }, String(failures)),
          ' 次失败',
        ),
        h(
          'p',
          { className: 'wso-runline' },
          `拦截阈值 ${meta.denyAt == null ? '—' : Number(meta.denyAt).toFixed(2)}`,
          h('span', { className: 'wso-sep' }, ' / '),
          `${meta.provider || 'vllm-sr'} · ${meta.model || '—'}`,
        ),
        share == null ? null : h('p', { className: 'wso-note' }, `缓存覆盖 ${share}% 的复核；未命中的调用才会真的等模型。`),
      )
    }

    function Boundary({ data }) {
      const meta = data?.meta || {}
      const live = Boolean(data)
      const roots = Array.isArray(meta.allowRoots) ? meta.allowRoots : []
      const fact = (label, value, title, mono) => [
        h('dt', { key: `${label}-dt` }, label),
        h('dd', { key: `${label}-dd`, title: title || '', className: mono ? 'wso-mono' : '' }, live ? value : '—'),
      ]
      return h(
        'div',
        { className: 'wso-block' },
        h('h2', { className: 'wso-label' }, '边界'),
        h(
          'dl',
          { className: 'wso-facts' },
          fact('默认判定', meta.onRefusal === 'ask' ? '转审批' : '直接拒绝'),
          fact('工作区', meta.root || '跟随会话', meta.root || '', true),
          fact('附加根', `${roots.length} 个`, roots.join('\n')),
          fact('超时 / 缓存', timed(meta), '', true),
          fact('shell 复核', meta.reviewShell ? '开' : '关'),
          fact('未分类复核', meta.reviewUnclassified ? '开' : '关'),
          fact('Trace', meta.trace ? '开' : '关'),
        ),
      )
    }

    function Margin({ data, live }) {
      if (!live) {
        return h('aside', { className: 'wso-margin' }, h(Readings, { live: false }))
      }
      const refreshed = data && Number.isFinite(new Date(data.generatedAt).getTime())
      return h(
        'aside',
        { className: 'wso-margin' },
        h(Readings, { counters: data?.counters, live }),
        h('div', { className: 'wso-rule' }),
        h(Model, { counters: data?.counters, meta: data?.meta || {}, live }),
        h('div', { className: 'wso-rule' }),
        h(Boundary, { data }),
        data && refreshed ? h('p', { className: 'wso-note' }, `上次刷新 ${clock(data.generatedAt)}`) : null,
      )
    }

    /** The full ledger, mounted as the `main` panel behind the sidebar row. */
    function WorkspaceOnlyPage() {
      const { data, error } = useStats()
      const rows = data && Array.isArray(data.recent) ? data.recent : []
      const limit = Number.isFinite(data?.recentLimit) ? data.recentLimit : RECENT_LIMIT_FALLBACK
      return h(
        'div',
        { className: 'wso-host' },
        h('style', null, STYLES),
        h(
          'div',
          { className: 'wso-root' },
          h(Head, { data, error }),
          error && data
            ? h('p', { className: 'wso-alert' }, `读数刷新失败，下面是最后一次成功快照：${error}`)
            : null,
          h(
            'div',
            { className: 'wso-inner' },
            h(
              'div',
              { className: 'wso-body' },
              h(Ledger, { data, rows, limit, error }),
              h(Margin, { data, live: Boolean(data) }),
            ),
          ),
        ),
      )
    }

    /** The same grammar, three rows deep, for the plugin's own detail page. */
    function WorkspaceOnlyCard({ subject }) {
      const { data, error } = useStats()
      const name = subjectName(subject)
      if (!matches(name)) return null
      const counters = data?.counters
      const rows = data && Array.isArray(data.recent) ? data.recent.slice(0, CARD_ROWS) : []
      return h(
        'div',
        { className: 'wso-host wso-compact' },
        h('style', null, STYLES),
        h(
          'div',
          { className: 'wso-root', style: { padding: 0, background: 'transparent', minHeight: 'auto' } },
          h(
            'div',
            { className: 'wso-card' },
            h(
              'div',
              { className: 'wso-card-readings' },
              h('span', null, '拦截 ', h('b', { className: data && count(counters, 'blocked') > 0 ? 'deny' : '' }, liveValue(data, count(counters, 'blocked')))),
              h('span', null, '审批 ', h('b', { className: data && count(counters, 'asked') > 0 ? 'ask' : '' }, liveValue(data, count(counters, 'asked')))),
              h('span', null, '检查 ', h('b', null, data ? count(counters, 'calls').toLocaleString('zh-CN') : '—')),
              h('span', null, '模型 ', h('b', null, data ? String(count(counters, 'modelCalls')) : '—')),
            ),
            rows.length > 0
              ? h('ol', { className: 'wso-rows' }, rows.map((row, index) => h(Row, { row, key: `${row.at}-${index}` })))
              : h(
                  'p',
                  { className: 'wso-card-foot' },
                  error ? `读数中断：${error}` : data ? '还没有越界：所有调用都落在工作区之内。' : '正在读取统计…',
                ),
            h('p', { className: 'wso-card-foot' }, '完整账簿：左侧边栏「Workspace Only」。'),
          ),
        ),
      )
    }

    function subjectName(subject) {
      if (typeof subject === 'string') return subject
      if (!subject || typeof subject !== 'object') return ''
      return String(subject.name || subject.packageName || subject.id || '')
    }

    function matches(name) {
      return name.includes(PACKAGE)
    }

    /** The rail icon: a shield, drawn from the text colour like the built-in rows. */
    function RailIcon(props) {
      const size = typeof props?.size === 'number' ? props.size : 18
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
        h('path', { d: 'M12 3l7 3v5.5c0 4.4-2.9 7.6-7 9.5-4.1-1.9-7-5.1-7-9.5V6l7-3z' }),
        h('path', { d: 'M9 11.5l2.2 2.2L15.5 9.4' }),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        // The left column: one rail icon in the panel list, and the page it opens. Each registration lives in the
        // scope it was injected into, so the loader disposes it with this package.
        const disposers = [
          ctx.slots.inject('sidebar.panellist', () =>
            ctx.slots.register({ name: 'sidebar.panellist', id: PACKAGE, order: 40, label: () => 'Workspace Only' }, RailIcon),
          ),
          ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PACKAGE }, WorkspaceOnlyPage)),
          // The plugin's own page keeps a compact recap, so the numbers sit where the configuration is.
          ctx.slots.inject('plugins.detail.section', () =>
            ctx.slots.register({ name: 'plugins.detail.section', id: 'wso-stats', order: 60, label: 'Workspace Only' }, WorkspaceOnlyCard),
          ),
        ]
        return () => {
          for (const dispose of disposers) dispose?.()
        }
      },
    }
  },
})
