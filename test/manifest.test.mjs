import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = async path => readFile(join(root, path), 'utf8')

test('the manifest names real files and a patch the host can apply', async () => {
  const manifest = JSON.parse(await read('package.json'))
  assert.equal(manifest.name, 'dsh-workspace-only')
  assert.equal(manifest.type, 'module')
  assert.equal(manifest.main, 'index.js')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  for (const path of ['index.js', 'src/scope.js', 'src/command.js', 'src/decide.js']) {
    assert.ok((await stat(join(root, path))).isFile(), path)
  }
  assert.equal(manifest.exports['./icon'], './icon.svg')
})

test('the patch inserts one row and the package it names is this one', async () => {
  const patch = await read('cordis.patch.yml')
  const manifest = JSON.parse(await read('package.json'))
  assert.match(patch, /insert:/)
  assert.match(patch, /id: workspace-only/)
  assert.ok(patch.includes(manifest.name), 'the row must name this package')
})

test('the display metadata is complete in both locales', async () => {
  for (const locale of ['en', 'zh']) {
    const file = JSON.parse(await read(`locale/${locale}.json`))
    assert.ok(file.meta.title.length > 0, locale)
    assert.ok(file.meta.description.length > 0, locale)
    assert.equal(file.meta.detail, 'docs/DETAIL.md')
    const detail = await stat(join(root, file.meta.detail))
    assert.ok(detail.size < 1024 * 1024, 'the detail file is under the display limit')
  }
})

test('the icon is a small SVG inside the package', async () => {
  const icon = await read('icon.svg')
  assert.match(icon, /^<svg[\s>]/)
  assert.match(icon, /viewBox="0 0 24 24"/)
  assert.ok((await stat(join(root, 'icon.svg'))).size <= 256 * 1024, 'the icon is under the display limit')
})

test('the module loads as the host will load it', async () => {
  const module = await import('../index.js')
  assert.equal(typeof module.apply, 'function')
  assert.equal(typeof module.resolveConfig, 'function')
})
