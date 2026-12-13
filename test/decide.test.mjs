import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDecider, parseAnswer } from '../src/decide.js'

const settings = {
  provider: 'vllm-sr',
  model: 'vllm-sr/d3-ultra',
  timeoutMs: 2000,
  cacheMs: 60_000,
}

/** A ctx whose `llm` streams one canned answer and records what it was asked. */
function harness(text, { fail = false } = {}) {
  const calls = []
  const llm = {
    stream(options) {
      calls.push(options)
      return (async function* () {
        if (fail) {
          yield { type: 'finish', reason: { kind: 'error', failure: { code: 'X', message: 'provider is down' } } }
          return
        }
        yield { type: 'text-delta', index: 0, text }
        yield { type: 'finish', reason: { kind: 'stop' } }
      })()
    },
  }
  return { calls, ctx: { get: key => (key === 'llm' ? llm : undefined) } }
}

test('an answer is the probability the model gave, clamped and explained', () => {
  assert.deepEqual(parseAnswer('{"outside": 0.8, "why": "names /etc"}'), { p: 0.8, why: 'names /etc' })
  assert.deepEqual(parseAnswer('Sure: {"outside": 4, "why": "x"}\n'), { p: 1, why: 'x' })
  assert.deepEqual(parseAnswer('{"outside": -1}'), { p: 0, why: '' })
  assert.throws(() => parseAnswer('no json here'), /no JSON/)
  assert.throws(() => parseAnswer('{"outside": "maybe"}'), /no probability/)
  assert.throws(() => parseAnswer('{oops}'), /malformed JSON/)
})

test('a review asks the configured model one question about the workspace', async () => {
  const { calls, ctx } = harness('{"outside": 0.1, "why": "reads a workspace file"}')
  const decide = createDecider(ctx, settings)
  const verdict = await decide.review({ tool: 'ops_bash', root: 'D:\\ws', command: 'node --test test/', signal: undefined })
  assert.equal(verdict.p, 0.1)

  assert.equal(calls.length, 1)
  const options = calls[0]
  assert.equal(options.provider, 'vllm-sr')
  assert.equal(options.model, 'vllm-sr/d3-ultra')
  assert.match(options.system, /outside the workspace/)
  assert.equal(options.messages.length, 1)
  assert.equal(options.messages[0].role, 'user')
  assert.equal(options.messages[0].source.kind, 'plugin:dsh-workspace-only')
  assert.ok(options.messages[0].id, 'the host expects a message id')
  assert.match(options.messages[0].content[0].text, /node --test test\//)
  assert.match(options.messages[0].content[0].text, /D:\\ws/)
  assert.ok(options.signal, 'the call carries a deadline')
})

test('the same question is answered once', async () => {
  const { calls, ctx } = harness('{"outside": 0.2, "why": "inside"}')
  const decide = createDecider(ctx, settings)
  await decide.review({ tool: 'ops_bash', root: '/ws', command: 'git status' })
  const again = await decide.review({ tool: 'ops_bash', root: '/ws', command: 'git status' })
  assert.equal(again.p, 0.2)
  assert.equal(calls.length, 1)

  await decide.review({ tool: 'read', root: '/ws', args: { file_path: 'src/a.c' } })
  await decide.review({ tool: 'read', root: '/ws', args: { file_path: 'src/a.c' } })
  assert.equal(calls.length, 2, 'an unnamed call caches by its arguments')
})

test('a provider that fails ends the stream as an error, not a silent answer', async () => {
  const { ctx } = harness('', { fail: true })
  const decide = createDecider(ctx, settings)
  await assert.rejects(decide.review({ tool: 'ops_bash', root: '/ws', command: 'ls' }), /provider is down/)
})

test('no llm service is a failure, not an answer', async () => {
  const decide = createDecider({ get: () => undefined }, settings)
  await assert.rejects(decide.review({ tool: 'ops_bash', root: '/ws', command: 'ls' }), /llm service is unavailable/)
})
