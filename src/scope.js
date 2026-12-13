/**
 * Where a call acts: every argument a tool names as a path, resolved against the session's working directory, and
 * whether it lands inside an allowed root. Pure file-system work with no model, so a call that plainly names an
 * outside path is refused before anything is asked.
 */
import { realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'

/** Windows and macOS default volumes compare names ignoring case, so comparisons fold them there. */
const CASE_FOLDING = process.platform === 'win32' || process.platform === 'darwin'

export const folded = value => (CASE_FOLDING ? value.toLowerCase() : value)

/** `~` and `~/x` as an absolute home path; anything else unchanged. */
export function expandHome(value) {
  if (value === '~') return homedir()
  if (/^~[\\/]/.test(value)) return join(homedir(), value.slice(2))
  return value
}

/** Whether a resolved `target` is `root` itself or sits below it. */
export function isWithin(root, target) {
  const rel = relative(root, target)
  return rel === '' || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`) && !rel.startsWith('../'))
}

const landings = new Map()

/**
 * The real location of `target`: the deepest ancestor that exists resolved through links, then the recorded rest
 * joined back on. A path that does not exist yet therefore resolves by its parent, which is the link that matters.
 */
export async function landing(target) {
  const start = resolve(target)
  const cached = landings.get(start)
  if (cached !== undefined) return cached
  const rest = []
  let head = start
  let real
  for (;;) {
    try {
      real = await realpath(head)
      break
    } catch {
      const parent = dirname(head)
      if (parent === head) return start
      rest.push(head.slice(parent.length).replace(/^[\\/]+/, ''))
      head = parent
    }
  }
  const landed = rest.length ? join(real, ...rest.reverse()) : real
  if (landings.size > 2048) landings.clear()
  landings.set(start, landed)
  return landed
}

/**
 * The landed path of `target` when it escapes every allowed root, or `undefined` when it lands inside one. Roots are
 * landed too, so a workspace reached through a symlinked directory still admits its own files.
 */
export async function escapeOf(target, roots) {
  const land = folded(await landing(target))
  for (const root of roots) {
    if (!root) continue
    const base = folded(await landing(root))
    if (isWithin(base, land)) return undefined
  }
  return land
}

const PATHY =
  /(?:^|_)(?:path|paths|file|files|filepath|file_name|dir|dirs|directory|directories|cwd|workdir|working_directory|root|roots|folder|folders|location|locations|script|script_path|archive|image|images|attachment|attachments)(?:$|_)/i

/**
 * An argument name as words: `sourcePaths`, `source_paths`, `capture-path` and `Capture Path` all read as the same
 * path-naming key.
 */
function keyWords(key) {
  return String(key)
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .toLowerCase()
}

/** Whether a tool named this argument as a file or directory. `file_path`, `sourcePaths` and `path` all count. */
export function isPathKey(key) {
  return PATHY.test(keyWords(key))
}

/** A value that can be a path at all: not blank, not multiline content, not a data URL. */
export function pathShaped(value) {
  return (
    typeof value === 'string' &&
    value.trim() !== '' &&
    value.length <= 2048 &&
    !/[\r\n]/.test(value) &&
    !/^data:/i.test(value)
  )
}

/**
 * Every `{where, value}` a call names as a path, looking through arrays of strings and of objects (`files: [{path}]`)
 * and through nested objects (`source_map: {path}`) up to four levels deep. Path arguments only: a description that
 * happens to contain `C:\x` is content, not a target.
 */
export function pathCandidates(args, depth = 0) {
  const out = []
  if (!args || typeof args !== 'object' || depth > 4) return out
  for (const [key, value] of Object.entries(args)) {
    if (typeof value === 'string') {
      if (isPathKey(key) && pathShaped(value)) out.push({ where: key, value })
      continue
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === 'string') {
          if (isPathKey(key) && pathShaped(item)) out.push({ where: `${key}[]`, value: item })
          continue
        }
        if (item && typeof item === 'object') {
          for (const [inner, nested] of Object.entries(item)) {
            if (typeof nested === 'string' && isPathKey(inner) && pathShaped(nested)) {
              out.push({ where: `${key}[].${inner}`, value: nested })
            }
          }
        }
      }
      continue
    }
    if (value && typeof value === 'object') out.push(...pathCandidates(value, depth + 1))
  }
  return out
}

/** A named path as the absolute path the tool would open. A relative path is relative to the workspace. */
export function absolute(root, value) {
  const expanded = expandHome(value.trim())
  return isAbsolute(expanded) ? expanded : resolve(root, expanded)
}
