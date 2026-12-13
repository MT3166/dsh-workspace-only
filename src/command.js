/**
 * Which files a command line reaches. A command is a program plus arguments, and its arguments carry paths the same
 * way a tool's argv does; this pulls them out (`C:\x`, `\\server\share`, `~/x`, `/etc/x`, `../x`) without running the
 * shell, so a command that plainly leaves the workspace is refused before any model is asked.
 *
 * A scanner is not a shell: quoting, expansion and aliases are left alone, and a command this cannot settle falls
 * through to System One as `uncertain` rather than being guessed at.
 */

/** Characters that end an unquoted word, so a path token stops before the next operator. */
const END = '\\s"\'`<>|;&)\\]}'
const GUARD = '(?<![\\w.\\/\\\\])'
/** A POSIX path also refuses a `/` that a scheme, a drive or a home marker already claimed. */
const GUARD_POSIX = '(?<![\\w.\\/~:\\\\])'

const RULES = [
  // A drive letter: C:\x, D:/x/y
  { kind: 'windows', re: new RegExp(`${GUARD}[A-Za-z]:[\\\\/][^${END}]*`, 'g') },
  // A network share: \\server\share\x
  { kind: 'unc', re: new RegExp(`${GUARD}\\\\\\\\[^${END}]*`, 'g') },
  // A home path: ~, ~/x, ~\x
  { kind: 'home', re: new RegExp(`${GUARD}~[\\\\/]?[^${END}]*`, 'g') },
  // An absolute POSIX path, but not the // of a URL scheme and not the tail of ~/x or C:/x
  { kind: 'posix', re: new RegExp(`${GUARD_POSIX}\\/(?!\\/)[^${END}]*`, 'g') },
  // A parent hop: ../x, ..\x
  { kind: 'parent', re: new RegExp(`${GUARD}\\.\\.[\\\\/][^${END}]*`, 'g') },
]

/** Device targets every shell writes to and none of them is information. */
const DEVICES = new Set(['/dev/null', '/dev/stdout', '/dev/stderr', '/dev/tty', '/dev/zero', 'nul', 'con', 'prn'])

/** Environment references whose value usually lies outside the workspace. */
const OUTSIDE_VARIABLES =
  /\$(?:HOME|USERPROFILE|APPDATA|LOCALAPPDATA|HOMEPATH|HOMEDRIVE|DSH_HOME|XDG_CONFIG_HOME|XDG_DATA_HOME)\b|%\s*(?:HOME|USERPROFILE|APPDATA|LOCALAPPDATA|HOMEPATH|HOMEDRIVE|DSH_HOME|XDG_CONFIG_HOME|XDG_DATA_HOME)\s*%/gi

/** A `cd`/`pushd` that climbs out of the working directory before anything else runs. */
const PATTERN_UP = /(?:^|[\s;&|(])(?:cd|pushd|chdir)\s+(?:\.\.[\\/]|\.\.(?:\s|$))/i

export function scanCommand(command) {
  const text = typeof command === 'string' ? command : ''
  const paths = []
  const seen = new Set()

  if (text.trim() === '') return { paths, uncertain: [], climbs: false }

  for (const { kind, re } of RULES) {
    re.lastIndex = 0
    for (const match of text.matchAll(re)) {
      const token = match[0]
      if (token.length < 2) continue
      if (kind === 'posix' && DEVICES.has(token.toLowerCase())) continue
      if (seen.has(token)) continue
      seen.add(token)
      paths.push({ kind, value: token })
    }
  }

  const uncertain = []
  for (const match of text.matchAll(OUTSIDE_VARIABLES)) uncertain.push(match[0])

  return { paths, uncertain, climbs: PATTERN_UP.test(text) }
}

/** A command as a single line for a prompt, bounded so a heredoc cannot fill the context. */
export function oneLine(command, limit = 3000) {
  const text = String(command ?? '').replace(/\s+/g, ' ').trim()
  return text.length > limit ? `${text.slice(0, limit)}…` : text
}
