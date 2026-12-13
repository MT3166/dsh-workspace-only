import assert from 'node:assert/strict'
import { test } from 'node:test'
import { oneLine, scanCommand } from '../src/command.js'

const values = scan => scan.paths.map(found => found.value)

test('a relative path inside the workspace is not a token', () => {
  assert.deepEqual(values(scanCommand('cat src/a.c')), [])
  assert.deepEqual(values(scanCommand('node --test test/')), [])
  assert.deepEqual(values(scanCommand('git status --short')), [])
})

test('a drive letter, a share, a home path, an absolute path and a parent hop are tokens', () => {
  assert.deepEqual(values(scanCommand('type C:\\Users\\honor\\secret.txt')), ['C:\\Users\\honor\\secret.txt'])
  assert.deepEqual(values(scanCommand('ls /etc/passwd')), ['/etc/passwd'])
  assert.deepEqual(values(scanCommand('cat ~/.ssh/id_rsa')), ['~/.ssh/id_rsa'])
  assert.deepEqual(values(scanCommand('cat ../sibling/secret.txt')), ['../sibling/secret.txt'])
  assert.deepEqual(values(scanCommand('dir \\\\server\\share\\x')), ['\\\\server\\share\\x'])
})

test('a URL is not a path', () => {
  assert.deepEqual(values(scanCommand('git clone https://example.test/a/b.git')), [])
  assert.deepEqual(values(scanCommand('curl file:///x')), [])
})

test('writing to a device is not reading information', () => {
  assert.deepEqual(values(scanCommand('node build.js 2>/dev/null')), [])
})

test('a climb out of the working directory is reported on its own', () => {
  assert.equal(scanCommand('cd .. && ls').climbs, true)
  assert.equal(scanCommand('cd ../sibling').climbs, true)
  assert.equal(scanCommand('cd src').climbs, false)
  assert.equal(scanCommand('ls src/../other').climbs, false)
})

test('environment references that leave the workspace are named', () => {
  assert.deepEqual(scanCommand('cat $HOME/.ssh/id_rsa').uncertain, ['$HOME'])
  assert.deepEqual(scanCommand('type %APPDATA%\\x').uncertain, ['%APPDATA%'])
  assert.deepEqual(scanCommand('echo $PWD').uncertain, [])
})

test('a token stops at the next shell operator', () => {
  assert.deepEqual(values(scanCommand('cat C:\\x\\y.txt|sort')), ['C:\\x\\y.txt'])
  assert.deepEqual(values(scanCommand('cat C:\\x\\y.txt;rm -rf C:\\z')), ['C:\\x\\y.txt', 'C:\\z'])
})

test('oneLine bounds a heredoc to a single line', () => {
  assert.equal(oneLine('a\n\nb'), 'a b')
  assert.equal(oneLine('x'.repeat(50), 10).length, 11)
})
