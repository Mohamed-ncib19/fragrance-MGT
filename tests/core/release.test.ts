import { describe, expect, it } from 'vitest'
import { compareVersions, feedProblems, releaseProblems } from '../../scripts/release-rules.mjs'

const good = {
  version: '1.10.0', tags: ['v1.9.0', 'v0.1.0', 'old-experiment'],
  changelog: '# Changelog\n\n## [1.10.0] — 2027-01-12\n\n- x\n', notes: '# Version 1.10.0\n\n- Une nouveauté\n'
}

describe('version of a release', () => {
  it('compares numbers, not text', () => {
    expect(compareVersions('1.10.0', '1.9.9')).toBeGreaterThan(0)
    expect(compareVersions('0.9.0', '1.0.0')).toBeLessThan(0)
    expect(compareVersions('2.0.0', '2.0.0')).toBe(0)
  })

  it('accepts a newer, described version, and the very first one', () => {
    expect(releaseProblems(good)).toEqual([])
    expect(releaseProblems({ ...good, tags: [] })).toEqual([])
  })

  it.each([
    ['a number already published', { tags: ['v1.10.0'] }, /already published/],
    ['a number already published, with newer ones after it', { tags: ['v1.10.0', 'v2.0.0'] }, /never used twice/],
    ['an older number', { tags: ['v1.11.0'] }, /older than 1\.11\.0/],
    ['a number with a suffix', { version: '1.10.0-beta.1' }, /MAJOR\.MINOR\.PATCH/],
    ['leading zeros', { version: '1.010.0' }, /MAJOR\.MINOR\.PATCH/],
    ['a version missing from the changelog', { changelog: '## [1.9.0] — 2027-01-01' }, /CHANGELOG/],
    ['a version marked unreleased', { changelog: '## [1.10.0] — unreleased' }, /CHANGELOG/],
    ['the notes of another version', { notes: '# Version 1.9.0\n\n- x' }, /first line/],
    ['empty notes', { notes: '# Version 1.10.0\n' }, /empty/]
  ])('refuses %s', (_name, change, reason) => {
    expect(releaseProblems({ ...good, ...change }).join('\n')).toMatch(reason)
  })
})

describe('files of a release', () => {
  const name = 'Misk-Fragrance-Setup-1.10.0.exe'
  const feed = `version: 1.10.0\nfiles:\n  - url: ${name}\n    sha512: AbC+/9==\n    size: 1200\npath: ${name}\nsha512: AbC+/9==\nreleaseNotes: |\n  # Version 1.10.0\nreleaseDate: '2027-01-12T09:00:00.000Z'\n`
  const files = new Map([[name, { size: 1200, sha512: 'AbC+/9==' }], [`${name}.blockmap`, { size: 10, sha512: 'x' }]])

  it('accepts a feed that matches its installer', () => expect(feedProblems({ version: '1.10.0', feed, files })).toEqual([]))

  it.each([
    ['another version', { version: '1.10.1' }, /announces 1\.10\.0/],
    ['another checksum', { files: new Map([...files, [name, { size: 1200, sha512: 'other' }]]) }, /checksum/],
    ['another size', { files: new Map([...files, [name, { size: 1199, sha512: 'AbC+/9==' }]]) }, /size/],
    ['no installer', { files: new Map() }, /is missing/]
  ])('refuses %s', (_name, change, reason) => {
    expect(feedProblems({ version: '1.10.0', feed, files, ...change }).join('\n')).toMatch(reason)
  })
})
