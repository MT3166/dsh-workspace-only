/**
 * The counters behind the plugin's own panels: what this guard refused, what it let through, and how many System One
 * judgements a session paid for. They live in the Host half only; the Client half reads a snapshot of them through the
 * package's own read-only route, so the browser never holds a second source of truth.
 *
 * Nothing here is persisted or per session: these are live counters for the running deployment, reset when the plugin
 * unloads.
 */

/** How many refusals the panel lists, newest first. */
const RECENT_LIMIT = 200

/** How many rows the ranked source/tool tables keep; the panel itself shows fewer. */
const RANKED_LIMIT = 8

/** Highest counts first, ties broken by name so a snapshot is stable between polls. */
function ranked(table) {
  return Object.entries(table)
    .filter(([, count]) => count > 0)
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, RANKED_LIMIT)
    .map(([key, count]) => ({ key, count }))
}

export function createStats() {
  const since = Date.now()
  const counters = {
    calls: 0,
    blocked: 0,
    asked: 0,
    allowed: 0,
    modelCalls: 0,
    modelFailures: 0,
    modelCached: 0,
  }
  const byReason = {}
  const byTool = {}
  const recent = []
  let meta = {}

  const bump = (table, key) => {
    if (!key) return
    table[key] = (table[key] ?? 0) + 1
  }

  return {
    /** The configuration this deployment resolved, for the panel's footer. Read-only facts only. */
    describe(facts) {
      meta = { ...facts }
    },

    /** One call reached this guard, before anything was decided about it. */
    seen(tool) {
      counters.calls += 1
      bump(byTool, tool)
    },

    /**
     * One call was refused. `kind` is the check that caught it (`path`, `command`, `system-one`, `error`), and `asked`
     * records whether the refusal was handed to the approval flow instead of being denied outright.
     */
    refused(kind, asked, tool, detail) {
      if (asked) counters.asked += 1
      else counters.blocked += 1
      bump(byReason, kind)
      recent.unshift({
        at: Date.now(),
        decision: asked ? 'ask' : 'deny',
        kind,
        tool: tool ?? 'unknown',
        detail: typeof detail === 'string' ? detail.slice(0, 200) : undefined,
      })
      if (recent.length > RECENT_LIMIT) recent.length = RECENT_LIMIT
    },

    /** One System One judgement: a cache hit costs nothing, a call may still fail. */
    model(outcome) {
      if (outcome === 'call') counters.modelCalls += 1
      else if (outcome === 'failure') counters.modelFailures += 1
      else if (outcome === 'cache') counters.modelCached += 1
    },

    /** The immutable snapshot the panels render. */
    snapshot() {
      counters.allowed = Math.max(0, counters.calls - counters.blocked - counters.asked)
      return {
        since,
        generatedAt: Date.now(),
        startedAt: new Date(since).toISOString(),
        uptimeMs: Date.now() - since,
        counters: { ...counters },
        byReason: { ...byReason },
        byTool: { ...byTool },
        topReasons: ranked(byReason),
        topTools: ranked(byTool),
        recent: recent.slice(),
        recentLimit: RECENT_LIMIT,
        meta: { ...meta },
      }
    },
  }
}
