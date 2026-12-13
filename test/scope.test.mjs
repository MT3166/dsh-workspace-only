import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, before, test } from 'node:test'
import {
  absolute,
  escapeOf,
  expandHome,
  isPathKey,
  isWithin,
  landing,
  pathCandidates,
} from '../src/scope.js'

let base = ''
let workspace = ''
let outside = ''

before(async () => {
  base = await mkdtemp(join(tmpdir(), 'ws-only-'))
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

test('isWithin holds a child and the root, and releases a sibling', () => {
  assert.equal(isWithin(workspace, join(workspace, 'src', 'a.c')), true)
  assert.equal(isWithin(workspace, workspace), true)
  assert.equal(isWithin(workspace, outside), false)
  assert.equal(isWithin(workspace, join(workspace, '..', 'outside')), false)
})

test('a relative path resolves against the workspace, an absolute one stands', () => {
  assert.equal(absolute(workspace, 'src/a.c'), resolve(workspace, 'src/a.c'))
  assert.equal(absolute(workspace, join(outside, 'secret.txt')), join(outside, 'secret.txt'))
})

test('~ is the home directory, not a directory called ~', () => {
  assert.equal(expandHome('~'), expandHome('~'))
  assert.ok(expandHome('~').includes(':') || expandHome('~').startsWith('/'))
  assert.equal(expandHome('~/x'), join(expandHome('~'), 'x'))
  assert.equal(expandHome('src/a.c'), 'src/a.c')
})

test('escapeOf admits what lands inside and reports what lands outside', async () => {
  assert.equal(await escapeOf(join(workspace, 'src', 'a.c'), [workspace]), undefined)
  assert.equal(await escapeOf(join(workspace, 'not-yet-created.c'), [workspace]), undefined)
  const escaped = await escapeOf(join(outside, 'secret.txt'), [workspace])
  assert.ok(escaped, 'an outside file must be reported')
  assert.equal(escaped.toLowerCase().endsWith('secret.txt'), true)
})

test('a file that does not exist resolves by the parent that does', async () => {
  const landed = await landing(join(workspace, 'no', 'such', 'file.txt'))
  assert.equal(landed, join(await landing(workspace), 'no', 'such', 'file.txt'))
})

test('a link inside the workspace that points outside is an escape', async t => {
  const link = join(workspace, 'escape')
  try {
    await symlink(outside, link, 'dir')
  } catch {
    t.skip('this account cannot create a directory link')
    return
  }
  const escaped = await escapeOf(join(link, 'secret.txt'), [workspace])
  assert.ok(escaped, 'a path through the link must be refused')
  assert.equal(escaped.toLowerCase().includes('outside'), true)
})

test('path keys are the arguments that name a file or a directory', () => {
  for (const key of ['path', 'file_path', 'filePath', 'files', 'sourcePaths', 'source_paths', 'capturePath', 'output_directory', 'workingDirectory', 'rootId']) {
    assert.equal(isPathKey(key), true, key)
  }
  for (const key of ['command', 'old_string', 'content', 'pattern', 'prompt', 'description', 'justification', 'glob', 'query']) {
    assert.equal(isPathKey(key), false, key)
  }
})

test('pathCandidates reads the paths a tool was handed, and only those', () => {
  const read = pathCandidates({ file_path: join(outside, 'secret.txt') })
  assert.deepEqual(read, [{ where: 'file_path', value: join(outside, 'secret.txt') }])

  const edit = pathCandidates({ file_path: 'src/a.c', old_string: 'x', new_string: join(outside, 'secret.txt') })
  assert.deepEqual(edit, [{ where: 'file_path', value: 'src/a.c' }])

  const present = pathCandidates({ files: [{ path: 'a.md', description: 'a file named C:\\x' }] })
  assert.deepEqual(present, [{ where: 'files[].path', value: 'a.md' }])

  const nested = pathCandidates({ source_map: { path: 'x.map' }, url: 'https://example.test/' })
  assert.deepEqual(nested, [{ where: 'path', value: 'x.map' }])

  assert.deepEqual(pathCandidates({ content: 'see C:\\Users\\x' }), [])
  assert.deepEqual(pathCandidates({}), [])
})
