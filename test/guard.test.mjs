import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { apply, resolveConfig } from '../index.js'

let base = ''
let workspace = ''
let outside = ''

before(async () => {
  base = await mkdtemp(join(tmpdir(), 'ws-only-guard-'))
  workspace = join(base, 'workspace')
  outside = join(base, 'outside')
  await mkdir(join(workspace, 'src'), { recursive: true })
  await mkdir(outside, { recursive: true })
  await writeFile(join(workspace, 'src', 'a.c'), 'int a;\n')
  await writeFile(join(outside, 'secret.txt'), 'nope\n')
})

after(async () => {
  if (base) await rm(base, { recursive: true, force: true })
})

/** A harness stand-in: listeners, the services the guard asks, and one streaming model answer. */
function harness({ answer = '{"outside": 0.9, "why": "names another directory"}', fail = false, config = {}, sandbox } = {}) {
  const listeners = {}
  const asked = []
  const llm = {
    stream(options) {
      asked.push(options)
      return (async function* () {
        if (fail) {
          yield { type: 'finish', reason: { kind: 'error', failure: { code: 'X', message: 'model is down' } } }
          return
        }
        yield { type: 'text-delta', index: 0, text: answer }
        yield { type: 'finish', reason: { kind: 'stop' } }
      })()
    },
  }
  const ctx = {
    on(name, listener) {
      listeners[name] = listener
    },
    get(key) {
      if (key === 'workingDirectory') return { ensure: async () => workspace }
      if (key === 'llm') return llm
      if (key === 'sandboxPolicy') {
        return sandbox === undefined
          ? undefined
          : { resolve: () => ({ mode: sandbox, workspaceRoot: workspace, additionalWritableRoots: [] }) }
      }
      return undefined
    },
  }
  apply(ctx, { reviewShell: true, allowRoots: [], ...config })
  const guard = listeners['tools/pre-execute']
  assert.ok(guard, 'the guard must listen on tools/pre-execute')
  return { asked, guard }
}

const call = (guard, name, args) => guard({ name, arguments: args, agent: { session: { id: 's' } }, signal: undefined }, async () => ({ kind: 'allow' }))

test('a named path outside the workspace is refused without asking anyone', async () => {
  const { guard, asked } = harness()
  const decision = await call(guard, 'read', { file_path: join(outside, 'secret.txt') })
  assert.equal(decision.kind, 'deny')
  assert.equal(decision.info.code, 'WS_OUTSIDE_WORKSPACE')
  assert.match(decision.reason, /outside the workspace/)
  assert.equal(asked.length, 0, 'a resolvable escape costs no model call')
  assert.equal(decision.reason.includes('nope'), false, 'the refused bytes must not come back')
})

test('a named path inside the workspace runs, and so does a relative one', async () => {
  const { guard } = harness()
  assert.equal((await call(guard, 'read', { file_path: join(workspace, 'src', 'a.c') })).kind, 'allow')
  assert.equal((await call(guard, 'edit', { file_path: 'src/a.c', old_string: 'a', new_string: 'b' })).kind, 'allow')
  assert.equal((await call(guard, 'read', { file_path: 'src/new.c' })).kind, 'allow')
})

test('a path named in content is not a target', async () => {
  const { guard } = harness()
  const decision = await call(guard, 'edit', {
    file_path: 'src/a.c',
    old_string: `x = "${join(outside, 'secret.txt')}"`,
    new_string: 'y',
  })
  assert.equal(decision.kind, 'allow')
})

test('a command that reaches outside is refused', async () => {
  const { guard, asked } = harness()
  for (const command of [
    'cat ../outside/secret.txt',
    'cat ~/.ssh/id_rsa',
    'ls /etc',
    `type ${join(outside, 'secret.txt')}`,
    'cd .. && ls',
  ]) {
    const decision = await call(guard, 'ops_bash', { command, description: 'read something' })
    assert.equal(decision.kind, 'deny', command)
    assert.equal(asked.length, 0, `no model call for ${command}`)
  }
})

test('a command inside the workspace goes to System One, which may still refuse it', async () => {
  const inside = harness({ answer: '{"outside": 0.05, "why": "reads a workspace file"}' })
  assert.equal((await call(inside.guard, 'ops_bash', { command: 'node --test test/' })).kind, 'allow')
  assert.equal(inside.asked.length, 1, 'the model was asked once')
  assert.match(inside.asked[0].messages[0].content[0].text, /node --test test\//)

  const suspicious = harness({ answer: '{"outside": 0.8, "why": "curl reads a remote document"}' })
  const decision = await call(suspicious.guard, 'ops_bash', { command: 'curl https://example.test/doc' })
  assert.equal(decision.kind, 'deny')
  assert.match(decision.reason, /System One/)
})

test('a repeated command is judged once', async () => {
  const { guard, asked } = harness({ answer: '{"outside": 0.05, "why": "inside"}' })
  await call(guard, 'ops_bash', { command: 'git status' })
  await call(guard, 'ops_bash', { command: 'git status' })
  assert.equal(asked.length, 1)
})

test('a call that names no path is left alone unless the row asks about everything', async () => {
  const quiet = harness()
  assert.equal((await call(quiet.guard, 'todo_write', { todos: [] })).kind, 'allow')
  assert.equal(quiet.asked.length, 0)

  const strict = harness({ answer: '{"outside": 0.7, "why": "unknown tool"}', config: { reviewUnclassified: true } })
  const decision = await call(strict.guard, 'todo_write', { todos: [] })
  assert.equal(decision.kind, 'deny')
  assert.equal(strict.asked.length, 1)
})

test('the configured allow roots are allowed beside the workspace', async () => {
  const spill = join(tmpdir(), 'dsh-spill-123.txt')
  const pinned = harness()
  assert.equal((await call(pinned.guard, 'read', { file_path: spill })).kind, 'deny')

  const withTemporary = harness({ config: { allowRoots: [tmpdir()] } })
  assert.equal((await call(withTemporary.guard, 'read', { file_path: spill })).kind, 'allow')

  assert.deepEqual(resolveConfig({}).allowRoots, [tmpdir()], 'the shipped row allows the spill directory')
})

test('a refusal never offers an approval unless onRefusal says so', async () => {
  const shipped = resolveConfig({})
  assert.equal(shipped.onRefusal, 'deny', 'out of the box a refusal is final')
  assert.equal(shipped.onError, 'deny', 'and a check that cannot answer refuses instead of asking')

  const { guard } = harness()
  const decision = await call(guard, 'read', { file_path: join(outside, 'secret.txt') })
  assert.equal(decision.kind, 'deny')
  assert.equal(decision.displayReason, undefined, 'a deny carries no question to approve')

  const asking = harness({ config: { onRefusal: 'ask' } })
  const handed = await call(asking.guard, 'read', { file_path: join(outside, 'secret.txt') })
  assert.equal(handed.kind, 'ask')
  assert.ok(handed.displayReason.en && handed.displayReason.zh)
})

test('a model that cannot answer falls back as configured', async () => {
  const shipped = harness({ fail: true })
  assert.equal((await call(shipped.guard, 'ops_bash', { command: 'git status' })).kind, 'deny', 'fails closed')
  const asking = harness({ fail: true, config: { onError: 'ask' } })
  assert.equal((await call(asking.guard, 'ops_bash', { command: 'git status' })).kind, 'ask')
  const allowing = harness({ fail: true, config: { onError: 'allow' } })
  assert.equal((await call(allowing.guard, 'ops_bash', { command: 'git status' })).kind, 'allow')
  const refusing = harness({ fail: true, config: { onError: 'deny' } })
  assert.equal((await call(refusing.guard, 'ops_bash', { command: 'git status' })).kind, 'deny')
})

test('a call outside any agent is still held to the process directory', async () => {
  const { guard } = harness()
  const decision = await guard({ name: 'read', arguments: { file_path: join(outside, 'secret.txt') } }, async () => ({ kind: 'allow' }))
  assert.equal(decision.kind, 'deny')
  assert.equal(decision.info.code, 'WS_OUTSIDE_WORKSPACE')
})

test('a session the user opened to full access is not policed at all', async () => {
  const full = harness({ sandbox: 'danger-full-access' })
  for (const [name, args] of [
    ['read', { file_path: join(outside, 'secret.txt') }],
    ['read', { file_path: '/etc/passwd' }],
    ['ops_bash', { command: 'cat ~/.ssh/id_rsa' }],
    ['ops_bash', { command: 'ls /etc' }],
  ]) {
    assert.equal((await call(full.guard, name, args)).kind, 'allow', `${name} ${JSON.stringify(args)}`)
  }
  assert.equal(full.asked.length, 0, 'an exempt session costs no model call')
})

test('read-only and workspace-write sessions stay guarded', async () => {
  for (const sandbox of ['read-only', 'workspace-write']) {
    const { guard } = harness({ sandbox })
    const decision = await call(guard, 'read', { file_path: join(outside, 'secret.txt') })
    assert.equal(decision.kind, 'deny', sandbox)
    assert.equal((await call(guard, 'read', { file_path: 'src/a.c' })).kind, 'allow', sandbox)
  }
})

test('a session mode the host cannot name stays guarded', async () => {
  const { guard } = harness({ sandbox: undefined })
  assert.equal((await call(guard, 'read', { file_path: '/etc/passwd' })).kind, 'deny')
})

test('an empty modes list guards every session, full access included', async () => {
  const { guard } = harness({ sandbox: 'danger-full-access', config: { modes: [] } })
  assert.equal((await call(guard, 'read', { file_path: '/etc/passwd' })).kind, 'deny')
  assert.deepEqual(resolveConfig({ modes: [] }).modes, [], 'an explicit empty list is every mode')
  assert.deepEqual(resolveConfig({ modes: ['read-only', 'nonsense'] }).modes, ['read-only'])
  assert.deepEqual(resolveConfig({ modes: ['full-access'] }).modes, ['read-only', 'workspace-write'], 'a typo keeps the default')
})
