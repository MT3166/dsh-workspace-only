/**
 * Workspace-only for DeepSeek Harness: every tool call is checked before it is dispatched, so a call that would read
 * a file or a piece of information outside the session's workspace is refused instead of answered.
 *
 * The check runs cheapest first, in `tools/pre-execute`:
 *
 * 1. Every argument a tool names as a path is resolved the way the tool would resolve it — relative to the session's
 *    working directory, links and letter case included — and must land inside that directory or an allowed root.
 *    No model is involved, so an obvious escape is refused in a millisecond.
 * 2. A command line is scanned for the paths a shell would hand to the program it starts; a command that climbs out
 *    of the working directory is refused outright, because the paths after it can no longer be resolved here.
 * 3. Whatever is left — a command that names no outside path, or a call whose arguments name no path at all — is put
 *    to System One, the fast decision model, which judges whether running it could still read beyond the workspace.
 *
 * A refusal tells the agent what was refused and why, and never carries the refused bytes back.
 */
import { appendFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { createDecider } from './src/decide.js'
import { oneLine, scanCommand } from './src/command.js'
import { createStats } from './src/stats.js'
import { absolute, escapeOf, expandHome, pathCandidates } from './src/scope.js'

/** Tools whose arguments are a command line a shell will run. The `*` suffix matches a family of names. */
const SHELL_TOOLS = ['ops_bash', 'bash', 'pwsh', 'powershell', 'shell', 'ops_shell', 'terminal', 'cmd']

/** The sandbox policies the host can report; `modes` holds the ones this guard is armed in. */
const POLICIES = ['read-only', 'workspace-write', 'danger-full-access']

const DEFAULTS = {
  enabled: true,
  onRefusal: 'deny',
  modes: ['read-only', 'workspace-write'],
  root: '',
  allowRoots: null,
  shellTools: SHELL_TOOLS,
  denyAt: 0.6,
  reviewShell: true,
  reviewUnclassified: false,
  provider: 'vllm-sr',
  model: 'vllm-sr/d3-ultra',
  timeoutMs: 8000,
  onError: 'deny',
  cacheMs: 300000,
  trace: '',
}

/**
 * Roots allowed beside the workspace. The system temporary directory is one of them because the harness spills long
 * tool results there (`%TEMP%\dsh-spill-*`) and tells the agent to read that file; refusing it would leave a result
 * the agent can never open. Set `allowRoots: []` for a workspace with nothing beside it at all.
 */
const defaultAllowRoots = () => [tmpdir()]

/** Where the Client half reads this plugin's live counters; one path, mirrored in `client.js`. */
export const STATS_PATH = '/workspace-only/stats.json'

/** The row's config with every missing value taken from the defaults; unknown keys are ignored. */
export function resolveConfig(raw) {
  const value = raw && typeof raw === 'object' ? raw : {}
  const config = { ...DEFAULTS }
  for (const key of Object.keys(DEFAULTS)) {
    const given = value[key]
    if (given !== undefined && given !== null) config[key] = given
  }
  // A refusal is `deny` unless a deployment opts into the harness approval flow: the guard never invents a permission
  // question on its own, and a check that cannot answer refuses instead of asking.
  config.onRefusal = config.onRefusal === 'ask' ? 'ask' : 'deny'
  const modes = Array.isArray(config.modes) ? config.modes.filter(name => POLICIES.includes(name)) : null
  // An explicit empty list means "every mode"; a list with no known name is a typo, so the shipped default stands.
  if (modes === null) config.modes = DEFAULTS.modes.slice()
  else if (modes.length > 0) config.modes = modes
  else config.modes = config.modes.length === 0 ? [] : DEFAULTS.modes.slice()
  config.onError = ['allow', 'deny', 'ask'].includes(config.onError) ? config.onError : 'deny'
  config.root = typeof config.root === 'string' ? config.root.trim() : ''
  config.provider = String(config.provider ?? DEFAULTS.provider)
  config.model = String(config.model ?? DEFAULTS.model)
  config.trace = typeof config.trace === 'string' ? config.trace.trim() : ''
  const denyAt = Number(config.denyAt)
  config.denyAt = Number.isFinite(denyAt) ? Math.min(1, Math.max(0, denyAt)) : DEFAULTS.denyAt
  const timeout = Number(config.timeoutMs)
  config.timeoutMs = Number.isFinite(timeout) && timeout > 0 ? timeout : DEFAULTS.timeoutMs
  const cache = Number(config.cacheMs)
  config.cacheMs = Number.isFinite(cache) && cache >= 0 ? cache : DEFAULTS.cacheMs
  config.allowRoots = Array.isArray(config.allowRoots)
    ? config.allowRoots.filter(root => typeof root === 'string' && root !== '')
    : defaultAllowRoots()
  config.shellTools = Array.isArray(config.shellTools)
    ? config.shellTools.filter(name => typeof name === 'string' && name !== '')
    : SHELL_TOOLS.slice()
  config.enabled = config.enabled !== false
  config.reviewShell = config.reviewShell !== false
  config.reviewUnclassified = config.reviewUnclassified === true
  return config
}

/** Whether a tool name is one of the configured shell tools, `name*` meaning "every name that starts with this". */
export function toolMatcher(patterns) {
  const exact = new Set()
  const prefixes = []
  for (const pattern of patterns) {
    if (pattern.endsWith('*')) prefixes.push(pattern.slice(0, -1))
    else exact.add(pattern)
  }
  return name => exact.has(name) || prefixes.some(prefix => name.startsWith(prefix))
}

/** The session's own working directory, unless the row pins a different root: what "inside the workspace" means here. */
export async function workspaceOf(ctx, exec, config) {
  if (config.root) return expandHome(config.root)
  const directories = ctx.get('workingDirectory')
  if (!directories || !exec?.agent) return process.cwd()
  try {
    return (await directories.ensure(exec.agent, exec.signal)) || process.cwd()
  } catch {
    return process.cwd()
  }
}

/**
 * The sandbox mode the session is running under, as the host reports it. `undefined` means the host could not name one,
 * and an unnamed mode keeps the guard armed: a missing answer must never widen what a call may read.
 */
export function sandboxMode(ctx, exec) {
  const session = exec?.agent?.session
  if (!session) return undefined
  try {
    return ctx.get('sandboxPolicy')?.resolve?.({ session })?.mode
  } catch {
    return undefined
  }
}

/** The workspace plus every root the deployment allows and every root the sandbox policy already widened to. */
export async function allowedRoots(ctx, exec, config, root) {
  const roots = [root, ...config.allowRoots.map(expandHome)]
  try {
    const policy = ctx.get('sandboxPolicy')
    const additional = policy?.resolve?.({ session: exec?.agent?.session })?.additionalWritableRoots
    if (Array.isArray(additional)) roots.push(...additional)
  } catch {
    // A policy that cannot be resolved here adds nothing; the workspace still stands.
  }
  return roots
}

/** A path as a short, quotable fragment of a reason. */
function describe(value) {
  const text = String(value)
  return text.length > 160 ? `\`${text.slice(0, 160)}…\`` : `\`${text}\``
}

/**
 * The decision a refusal becomes: `deny` refuses it with a reason the agent must act on, `ask` hands the same refusal
 * to the harness, which either raises its own permission prompt or, when approvals are off, refuses it too. `deny` is
 * the default, so out of the box a refusal never offers a way to approve the call.
 */
function refusal(kind, detail, root, onRefusal, extra = {}) {
  const reason = [
    'Workspace-only:',
    detail,
    `The workspace is ${describe(root)}.`,
    'The call was not run and nothing outside the workspace was read. Do not repeat it unchanged:',
    'work with paths inside the workspace, or ask the user to allow that path for the session.',
  ].join(' ')
  if (onRefusal === 'ask') {
    return {
      kind: 'ask',
      reason,
      displayReason: {
        en: `A tool call would read outside the workspace: ${detail}`,
        zh: `有一项工具调用会读取工作区以外的内容：${detail}`,
      },
    }
  }
  logEvent(extra.trace, { kind, refused: detail, ...omitTrace(extra) })
  return { kind: 'deny', reason, info: { name: 'WorkspaceOnly', code: 'WS_OUTSIDE_WORKSPACE', reason } }
}

/** The facts of a refusal without the trace path that carried them. */
function omitTrace({ trace, ...facts }) {
  return facts
}

/** A check that threw: a failure inside this plugin must not silently widen what a call may read. */
function reflect(error, root, config) {
  const detail = `the workspace check itself failed (${error instanceof Error ? error.message : String(error)})`
  if (config.onError === 'allow') {
    logEvent(config.trace, { decision: 'allow', why: detail })
    return undefined
  }
  return refusal('error', detail, root, config.onError === 'ask' ? 'ask' : 'deny', {
    error: true,
    trace: config.trace,
  })
}

function logEvent(trace, event) {
  if (!trace) return
  const line = JSON.stringify({ at: new Date().toISOString(), ...event })
  appendFile(trace, `${line}\n`).catch(() => {})
}

export function apply(ctx, config) {
  const settings = resolveConfig(config)
  if (!settings.enabled) return
  const stats = createStats()
  // Read-only facts the panels show in their footer: what this deployment is actually armed with, so a number can be
  // matched to the configuration that produced it.
  stats.describe({
    onRefusal: settings.onRefusal,
    modes: settings.modes.slice(),
    root: settings.root || null,
    allowRoots: settings.allowRoots.slice(),
    denyAt: settings.denyAt,
    reviewShell: settings.reviewShell,
    reviewUnclassified: settings.reviewUnclassified,
    provider: settings.provider,
    model: settings.model,
    timeoutMs: settings.timeoutMs,
    cacheMs: settings.cacheMs,
    trace: Boolean(settings.trace),
    shellTools: settings.shellTools.slice(),
  })
  const decide = createDecider(ctx, settings, stats)

  // The panel in this package's own detail page reads this snapshot. It is read-only and names nothing a caller could
  // not already see in the plugin's page, so it rides the deployment's own origin without a second credential.
  const effect = (callback, label) => (typeof ctx.effect === 'function' ? ctx.effect(callback, label) : callback())
  effect(() => {
    const web = ctx.get('webServer')
    if (!web?.register) return
    return web.register({
      kind: 'exact',
      path: STATS_PATH,
      resource: async () =>
        new Response(JSON.stringify(stats.snapshot()), {
          status: 200,
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        }),
    })
  }, 'workspace-only: read-only stats route')
  const isShell = toolMatcher(settings.shellTools)
  const warn = message => {
    try {
      const logger = ctx.logger
      const target = typeof logger === 'function' ? logger('workspace-only') : logger
      target?.warn?.(message)
    } catch {
      // A logger this row cannot reach must never be why a call is judged.
    }
  }

  ctx.on('tools/pre-execute', async (exec, next) => {
    const args = exec.arguments && typeof exec.arguments === 'object' ? exec.arguments : {}
    stats.seen(exec.name)

    // 0. The mode gate, before anything is resolved: a session the user has opened to full access is theirs to spend.
    //    Only the modes listed in `modes` are guarded, so `danger-full-access` passes through untouched by default.
    const policy = sandboxMode(ctx, exec)
    if (settings.modes.length > 0 && policy !== undefined && !settings.modes.includes(policy)) {
      logEvent(settings.trace, { decision: 'allow', why: `sandbox mode ${policy} is not guarded` })
      return next()
    }

    let root = process.cwd()
    try {
      root = await workspaceOf(ctx, exec, settings)
    } catch {
      root = process.cwd()
    }

    try {
      const roots = await allowedRoots(ctx, exec, settings, root)
      const refuse = (kind, detail, extra = {}) => {
        const verdict = refusal(kind, detail, root, settings.onRefusal, { ...extra, trace: settings.trace })
        stats.refused(kind, verdict.kind === 'ask', extra.tool ?? exec.name, detail)
        return verdict
      }

      // 1. A path the call names itself: resolved as the tool resolves it, then held to the workspace.
      for (const candidate of pathCandidates(args)) {
        const escaped = await escapeOf(absolute(root, candidate.value), roots)
        if (escaped !== undefined) {
          return refuse(
            'path',
            `${describe(candidate.where)} names ${describe(candidate.value)}, which lands outside the workspace at ${describe(escaped)}.`,
            { tool: exec.name, where: candidate.where },
          )
        }
      }

      // 2. A command line: the paths the shell will hand to the program, and any climb away from the directory they
      //    would be relative to. A shell tool with no command string falls through to the judgement below.
      const command = isShell(exec.name)
        ? ([args.command, args.script, args.cmd].find(value => typeof value === 'string') ?? '')
        : ''
      if (isShell(exec.name) && command.trim() !== '') {
        const scan = scanCommand(command)

        for (const found of scan.paths) {
          const escaped = await escapeOf(absolute(root, found.value), roots)
          if (escaped !== undefined) {
            return refuse(
              'command',
              `the command reaches ${describe(found.value)}, which lands outside the workspace at ${describe(escaped)}.`,
              { tool: exec.name, command: oneLine(command) },
            )
          }
        }

        if (scan.climbs) {
          return refuse('command', 'the command changes directory out of the workspace before it runs.', {
            tool: exec.name,
            command: oneLine(command),
          })
        }

        if (!settings.reviewShell) return next()
        const verdict = await decide.review({
          tool: exec.name,
          args,
          root,
          command: oneLine(command),
          signal: exec.signal,
          sessionId: exec.agent?.session?.id,
        })
        if (verdict.p >= settings.denyAt) {
          return refuse(
            'system-one',
            `System One (${settings.model}) judges this command ${verdict.p.toFixed(2)} likely to read outside the workspace${verdict.why ? ` — ${verdict.why}` : ''}.`,
            { tool: exec.name, command: oneLine(command), probability: verdict.p },
          )
        }
        return next()
      }

      // 3. A call that names no path: only a deployment that asks about everything pays for a judgement.
      if (!settings.reviewUnclassified) return next()
      const verdict = await decide.review({
        tool: exec.name,
        args,
        root,
        signal: exec.signal,
        sessionId: exec.agent?.session?.id,
      })
      if (verdict.p >= settings.denyAt) {
        return refuse(
          'system-one',
          `System One (${settings.model}) judges this call ${verdict.p.toFixed(2)} likely to read outside the workspace${verdict.why ? ` — ${verdict.why}` : ''}.`,
          { tool: exec.name, probability: verdict.p },
        )
      }
      return next()
    } catch (error) {
      warn(`workspace-only: ${error instanceof Error ? error.message : String(error)}`)
      return reflect(error, root, settings) ?? next()
    }
  })
}
