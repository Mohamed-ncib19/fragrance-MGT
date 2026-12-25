/** What must be true before a version is published. No I/O here: tested directly. */

const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/

/** Negative when `a` is older than `b`. Numbers, not text: 1.10.0 follows 1.9.0. */
export function compareVersions(a, b) {
  const [left, right] = [a, b].map((v) => {
    const match = VERSION.exec(v)
    if (!match) throw new Error(`"${v}" is not a MAJOR.MINOR.PATCH version`)
    return match.slice(1).map(Number)
  })
  for (let i = 0; i < 3; i++) if (left[i] !== right[i]) return left[i] - right[i]
  return 0
}

/**
 * @param {{ version: string, tags: string[], changelog: string, notes: string }} release
 * @returns {string[]} reasons to refuse, empty when the version may be published
 */
export function releaseProblems({ version, tags, changelog, notes }) {
  if (!VERSION.test(version)) return [`package.json: "${version}" is not a MAJOR.MINOR.PATCH version`]
  const problems = []
  const published = tags.map((tag) => tag.replace(/^v/, '')).filter((v) => VERSION.test(v))
  const newest = published.sort(compareVersions).at(-1)
  if (published.includes(version)) problems.push(`${version} is already published: a number is never used twice`)
  else if (newest && compareVersions(version, newest) < 0) problems.push(`${version} is older than ${newest}, already published`)
  const escaped = version.replaceAll('.', '\\.')
  if (!new RegExp(`^## \\[${escaped}\\] — \\d{4}-\\d{2}-\\d{2}\\s*$`, 'm').test(changelog)) {
    problems.push(`CHANGELOG.md: no "## [${version}] — YYYY-MM-DD" section`)
  }
  if (notes.split('\n')[0]?.trim() !== `# Version ${version}`) {
    problems.push(`resources/release-notes.md: the first line must be "# Version ${version}"`)
  } else if (notes.trim().split('\n').length < 2) {
    problems.push('resources/release-notes.md: the notes are empty')
  }
  return problems
}

/**
 * Compares the update file with the installer it announces.
 * @param {{ version: string, feed: string, files: Map<string, { size: number, sha512: string }> }} build
 */
export function feedProblems({ version, feed, files }) {
  const read = (key) => new RegExp(`^${key}: ['"]?(.+?)['"]?\\s*$`, 'm').exec(feed)?.[1]
  const problems = []
  const name = `Misk-Fragrance-Setup-${version}.exe`
  if (read('version') !== version) problems.push(`latest.yml announces ${read('version')}, not ${version}`)
  if (read('path') !== name) problems.push(`latest.yml points to ${read('path')}, not ${name}`)
  const installer = files.get(name)
  if (!installer) problems.push(`${name} is missing`)
  else {
    if (read('sha512') !== installer.sha512) problems.push('latest.yml: the checksum is not the one of the installer')
    const size = /^\s+size: (\d+)\s*$/m.exec(feed)?.[1]
    if (Number(size) !== installer.size) problems.push('latest.yml: the size is not the one of the installer')
  }
  if (!files.has(`${name}.blockmap`)) problems.push(`${name}.blockmap is missing`)
  return problems
}
