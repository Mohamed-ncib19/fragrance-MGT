/**
 * Refuses a release that breaks the rules of RELEASE.md.
 *
 *   node scripts/check-release.mjs               the version, before building
 *   node scripts/check-release.mjs <folder>      the built files, before publishing
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { feedProblems, releaseProblems } from './release-rules.mjs'

const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'))
const folder = process.argv[2]
let problems
if (folder) {
  const files = new Map(
    fs.readdirSync(folder).filter((name) => /\.(exe|blockmap)$/.test(name)).map((name) => {
      const content = fs.readFileSync(path.join(folder, name))
      return [name, { size: content.length, sha512: createHash('sha512').update(content).digest('base64') }]
    })
  )
  problems = feedProblems({ version, files, feed: fs.readFileSync(path.join(folder, 'latest.yml'), 'utf8') })
} else {
  const remote = execFileSync('git', ['ls-remote', '--tags', '--refs', 'origin'], { encoding: 'utf8' })
  problems = releaseProblems({
    version,
    tags: remote.split('\n').filter(Boolean).map((line) => line.split('refs/tags/')[1]),
    changelog: fs.readFileSync('CHANGELOG.md', 'utf8'),
    notes: fs.readFileSync('resources/release-notes.md', 'utf8')
  })
}
for (const problem of problems) console.error(`REFUSED  ${problem}`)
if (problems.length === 0) console.log(`ok  ${version}${folder ? ' files' : ''}`)
process.exit(problems.length === 0 ? 0 : 1)
