/**
 * The Client half and the counter snapshot it renders. The browser bundle is a classic script wrapped in
 * `window.__ModuleLoader__.load`, so these tests stub that loader (plus `React`) and check what the factory returns and
 * what `apply` registers.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createStats } from '../src/stats.js'

/** The barest React a slot renderer needs: elements, one state cell and effects that never run. */
function stubReact() {
  return {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useState: initial => [initial, () => {}],
    useEffect: () => {},
    useMemo: factory => factory(),
    useCallback: fn => fn,
  }
}

/** Invoke the function components the tree carries, the way the app's renderer would, so text can be read back. */
function toTree(node) {
  if (node == null || typeof node !== 'object') return node
  const { type, props = {}, children = [] } = node
  if (typeof type === 'function') {
    return toTree(type({ ...props, children: children.length > 0 ? children : undefined }))
  }
  return { ...node, children: children.map(toTree) }
}

function stubSlots() {
  const registrations = []
  const injected = []
  return {
    registrations,
    injected,
    slots: {
      register(options, component) {
        registrations.push({ options, component })
        return () => {}
      },
      inject(name, callback) {
        injected.push(name)
        return callback()
      },
    },
  }
}

/** Load the classic script the way the app's module loader does, and hand back the module it registered. */
async function loadClient(bust) {
  let registration
  globalThis.window = { __ModuleLoader__: { load(options) { registration = options } } }
  await import(`../client.js?bust=${bust}`)
  assert.ok(registration, 'the script registers itself with __ModuleLoader__.load')
  assert.equal(registration.id, 'dsh-workspace-only')
  assert.equal(typeof registration.factory, 'function')
  return registration.factory(name => {
    if (name === 'react') return globalThis.React
    throw new Error(`unexpected module ${name}`)
  })
}

test('the panel list gets one row and the main column gets its page', async () => {
  globalThis.React = stubReact()
  const module = await loadClient(1)
  assert.deepEqual(module.inject, ['slots'], 'the loader supplies the slot service')

  const { slots, registrations, injected } = stubSlots()
  const dispose = module.apply({ slots })

  assert.deepEqual(injected, ['sidebar.panellist', 'main', 'plugins.detail.section'])
  assert.deepEqual(registrations.map(entry => entry.options.name), ['sidebar.panellist', 'main', 'plugins.detail.section'])
  const [icon, page, card] = registrations
  assert.equal(icon.options.id, 'dsh-workspace-only')
  assert.equal(icon.options.order, 40)
  assert.equal(icon.options.label(), 'Workspace Only')
  assert.equal(page.options.key, 'dsh-workspace-only', 'the sidebar list resolves a panel by this key')
  assert.equal(card.options.id, 'wso-stats')

  // The icon is a square shield sized from the owner props, drawn from the current text colour.
  const svg = icon.component({ size: 18 })
  assert.equal(svg.type, 'svg')
  assert.equal(svg.props.width, 18)
  assert.equal(svg.props.stroke, 'currentColor')

  assert.equal(typeof dispose, 'function')
  dispose()
})

test('the card only shows on this package, the page renders either way', async () => {
  globalThis.React = stubReact()
  const module = await loadClient(2)
  const { slots, registrations } = stubSlots()
  module.apply({ slots })

  const [, , card] = registrations
  assert.equal(card.component({ subject: { name: 'dsh-free-search' } }), null)
  const rendered = card.component({ subject: { name: 'dsh-workspace-only' } })
  assert.ok(rendered, 'this package gets the card')

  const page = toTree(registrations[1].component({}))
  assert.ok(page, 'the sidebar page always renders')
  assert.equal(page.children[0].type, 'style', 'the page carries its own stylesheet')
  assert.equal(page.children[1].props.className, 'wso-root')
  const text = JSON.stringify(page)
  assert.match(text, /正在读取统计/, 'with no snapshot yet the page says so instead of showing zeros')
  assert.match(text, /读数/, 'the margin still names its readings')
  assert.match(text, /正在读取统计/, 'and the header says it is still reading, not that the guard is up')
  assert.doesNotMatch(text, /正在连通|等待第一份快照|尚未连通/, 'one vocabulary for the pending state')
  assert.doesNotMatch(text, /已拦截[^}]*>0</, 'the readings stay dashes until a snapshot exists')
})

test('the snapshot ranks sources and tools and names the deployment', () => {
  const stats = createStats()
  stats.describe({ onRefusal: 'deny', modes: ['read-only'], denyAt: 0.6, model: 'vllm-sr/d3-ultra' })
  for (let index = 0; index < 3; index += 1) stats.seen('ops_bash')
  stats.seen('read')
  stats.refused('path', false, 'read', 'names an outside path')
  stats.refused('path', false, 'read', 'again')
  stats.refused('system-one', true, 'ops_bash', 'the model judged it outside')

  const snapshot = stats.snapshot()
  assert.deepEqual(snapshot.topTools, [
    { key: 'ops_bash', count: 3 },
    { key: 'read', count: 1 },
  ])
  assert.deepEqual(snapshot.topReasons, [
    { key: 'path', count: 2 },
    { key: 'system-one', count: 1 },
  ])
  assert.equal(snapshot.recentLimit, 200)
  assert.equal(snapshot.meta.onRefusal, 'deny')
  assert.equal(snapshot.meta.model, 'vllm-sr/d3-ultra')
  assert.match(snapshot.startedAt, /^\d{4}-\d{2}-\d{2}T/)
})
