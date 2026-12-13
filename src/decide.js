/**
 * System One: the fast decision model that answers one question about a call — would running it read information from
 * outside the workspace? It is reached through the harness's own `llm` service, so the router that already serves
 * System Two serves this check too and no second endpoint or credential is involved.
 *
 * Answers are cached by the question that was asked, so a repeated call costs nothing and a session that keeps
 * running the same command is not billed for the same judgement twice.
 */

const SYSTEM = [
  'You answer one yes/no question about a tool call an AI coding agent is about to run inside a workspace.',
  'The question is scope only: would running this call read a file, a directory listing, an environment value, a',
  'credential or any other information that lives outside the workspace?',
  'Judge the call as written, not what the agent says it intends. A call that stays inside is 0. A call that plainly',
  'names an outside path — another drive, /etc, a home directory, a parent directory, a sibling checkout — is 1.',
  'A command that could go either way goes in between. Writing a new file inside the workspace is inside.',
  'Answer with one JSON object and nothing else:',
  '{"outside": <probability from 0 to 1>, "why": "<at most 12 words>"}',
].join('\n')

export function createDecider(ctx, config, stats) {
  const answers = new Map()

  const remember = (key, answer) => {
    if (answers.size > 512) answers.clear()
    answers.set(key, { ...answer, at: Date.now() })
  }

  function recall(key) {
    const hit = answers.get(key)
    if (!hit) return undefined
    if (Date.now() - hit.at > config.cacheMs) return undefined
    return hit
  }

  async function ask({ key, prompt, signal, sessionId }) {
    const hit = recall(key)
    if (hit) {
      stats?.model('cache')
      return hit
    }

    const llm = ctx.get('llm')
    if (!llm) throw new Error('the llm service is unavailable')

    const timer = new AbortController()
    const deadline = setTimeout(() => timer.abort(), config.timeoutMs)
    const composed = signal ? AbortSignal.any([signal, timer.signal]) : timer.signal

    try {
      stats?.model('call')
      const stream = llm.stream({
        provider: config.provider,
        model: config.model,
        sessionId,
        system: SYSTEM,
        messages: [
          {
            // The id and producer-owned source kind a plugin message carries, as the host expects.
            id: crypto.randomUUID(),
            role: 'user',
            content: [{ type: 'text', text: prompt }],
            source: { kind: 'plugin:dsh-workspace-only' },
          },
        ],
        maxTokens: 120,
        temperature: 0,
        signal: composed,
      })

      let text = ''
      for await (const chunk of stream) {
        if (chunk?.type === 'text-delta') text += chunk.text
        else if (chunk?.type === 'finish') {
          if (chunk.reason?.kind === 'error') throw new Error(chunk.reason.failure?.message ?? 'the model failed')
          if (chunk.reason?.kind === 'aborted') throw new Error(chunk.reason.failure?.message ?? 'the model was aborted')
        }
      }

      const answer = parseAnswer(text)
      remember(key, answer)
      return answer
    } catch (error) {
      stats?.model('failure')
      throw error
    } finally {
      clearTimeout(deadline)
    }
  }

  return {
    /** One judgement about one call; the caller decides what a probability means. */
    async review({ tool, args, root, signal, sessionId, command }) {
      const key = command === undefined ? `call\u0000${tool}\u0000${JSON.stringify(args)}` : `shell\u0000${command}`
      const lines = [`Workspace: ${root}`, `Tool: ${tool}`]
      if (command !== undefined) {
        lines.push('Command:', command)
        if (args?.workdir) lines.push(`Working directory: ${String(args.workdir)}`)
      } else {
        lines.push('Arguments:', JSON.stringify(args, null, 2).slice(0, 4000))
      }
      return ask({ key: key.slice(0, 8000), prompt: lines.join('\n'), signal, sessionId })
    },
  }
}

/** The one JSON object the model was asked for, clamped to a probability, or a thrown error. */
export function parseAnswer(text) {
  const raw = String(text ?? '')
  const json = raw.match(/\{[\s\S]*\}/)
  if (!json) throw new Error('the model answered no JSON')
  let value
  try {
    value = JSON.parse(json[0])
  } catch {
    throw new Error('the model answered malformed JSON')
  }
  const outside = Number(value?.outside)
  if (!Number.isFinite(outside)) throw new Error('the model answered no probability')
  const why = String(value?.why ?? '').replace(/\s+/g, ' ').trim().slice(0, 160)
  return { p: Math.min(1, Math.max(0, outside)), why }
}
