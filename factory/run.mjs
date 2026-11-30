import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const slices = JSON.parse(readFileSync(new URL('./slices.json', import.meta.url)))
const [action, id, base] = process.argv.slice(2)
const slice = slices.find(item => item.id === id)
if (action === 'list') {
  for (const item of slices) console.log(item.id, item.journey)
} else if (action === 'show' && slice) {
  console.log(JSON.stringify(slice, null, 2))
} else if (action === 'check' && slice && base && !base.startsWith('-')) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean)
  const changed = new Set([...git('diff', '--no-renames', '--name-only', '-z', base, '--'), ...git('ls-files', '--others', '--exclude-standard', '-z')])
  const outside = [...changed].filter(path => !path.startsWith('frontend/') || !slice.files.includes(path))
  if (!changed.size || outside.length) {
    console.error(!changed.size ? 'Empty slice' : 'Outside brief: ' + outside.join(', '))
    process.exitCode = 1
  } else {
    console.log('Scope passed:', [...changed].join(', '))
  }
} else {
  console.error('Usage: node factory/run.mjs list | show ID | check ID BASE')
  process.exitCode = 2
}
