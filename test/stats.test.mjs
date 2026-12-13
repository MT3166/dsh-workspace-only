import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { apply } from '../index.js'
import { createStats } from '../src/stats.js'

test('the counters keep refusals, approvals and model calls apart', () => {
  const stats = createStats()
  stats.seen('read')
  stats.seen('bash')
  stats.refused('path', false, 'read', 'names an outside path')
  stats.refused('system-one', true, 'bash', 'the model judged it outside')
  stats.model('call')
  stats.model('cache')
  stats.model('failure')

  const snapshot = stats.snapshot()
  assert.equal(snapshot.counters.calls, 2)
  assert.equal(snapshot.counters.blocked, 1)
  assert.equal(snapshot.counters.asked, 1)
  assert.equal(snapshot.counters.allowed, 0, 'a refused call is never also counted as allowed')
  assert.equal(snapshot.counters.modelCalls, 1)
  assert.equal(snapshot.counters.modelFailures, 1)
  assert.equal(snapshot.byReason.path, 1)
  assert.equal(snapshot.byTool.bash, 1)
  assert.equal(snapshot.recent.length, 2)
  assert.equal(snapshot.recent[0].decision, 'ask', 'the newest refusal is first')
})

test('every call is accounted for exactly once', () => {
  const stats = createStats()
  for (const tool of ['read', 'bash', 'grep']) stats.seen(tool)
  stats.refused('command', false, 'bash', 'climbs out')
  const snapshot = stats.snapshot()
  const { calls, blocked, asked, allowed } = snapshot.counters
  assert.equal(blocked + asked + allowed, calls)
  assert.deepEqual(Object.keys(snapshot.byTool).sort(), ['bash', 'grep', 'read'])
})

test('the plugin registers one read-only route that serves its own snapshot', async () => {  const routes = []
  const webServer = {
    register(route) {
      routes.push(route)
      return () => {}
    },
  }
  const ctx = {
    on() {},
    get(key) {
      if (key === 'webServer') return webServer
      return undefined
    },
  }
  apply(ctx, { enabled: true, allowRoots: [] })

  assert.equal(routes.length, 1, 'one route, no more')
  const [route] = routes
  assert.equal(route.kind, 'exact')
  assert.equal(route.path, '/workspace-only/stats.json')

  const response = await route.resource()
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type'), /application\/json/)
  const snapshot = await response.json()
  assert.equal(snapshot.counters.calls, 0)
  assert.ok(Array.isArray(snapshot.recent))
})

test('a real refusal reaches the route the panel reads', async () => {
  const base = await mkdtemp(join(tmpdir(), 'ws-only-stats-'))
  const workspace = join(base, 'workspace')
  const outside = join(base, 'outside')
  await mkdir(workspace, { recursive: true })
  await mkdir(outside, { recursive: true })
  await writeFile(join(outside, 'secret.txt'), 'nope\n')

  let routes = []
  const listeners = {}
  const ctx = {
    on(name, listener) {
      listeners[name] = listener
    },
    effect(callback) {
      return callback()
    },
    get(key) {
      if (key === 'workingDirectory') return { ensure: async () => workspace }
      if (key === 'webServer') return { register: route => (routes.push(route), () => {}) }
      return undefined
    },
  }
  apply(ctx, { enabled: true, allowRoots: [] })
  try {
    const read = listeners['tools/pre-execute']
    const decision = await read(
      { name: 'read', arguments: { file_path: join(outside, 'secret.txt') }, agent: { session: { id: 's' } } },
      async () => ({ kind: 'allow' }),
    )
    assert.equal(decision.kind, 'deny')

    const snapshot = await (await routes[0].resource()).json()
    assert.equal(snapshot.counters.calls, 1)
    assert.equal(snapshot.counters.blocked, 1)
    assert.equal(snapshot.counters.allowed, 0)
    assert.equal(snapshot.byReason.path, 1)
    assert.equal(snapshot.recent[0].tool, 'read')
    assert.match(snapshot.recent[0].detail, /outside the workspace at/)
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})
