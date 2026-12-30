// Publishes dist/ as the only commit of the gh-pages branch.
import { execFileSync as run } from 'node:child_process'
import { mkdtempSync, cpSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const git = (...a) => run('git', a, { cwd: dir, stdio: 'inherit' })
const remote = run('git', ['remote', 'get-url', 'origin']).toString().trim()
const rev = run('git', ['rev-parse', '--short', 'HEAD']).toString().trim()
const [name, email] = ['user.name', 'user.email'].map((k) => run('git', ['config', k]).toString().trim())
const dir = mkdtempSync(join(tmpdir(), 'desk-'))
cpSync('dist', dir, { recursive: true })
writeFileSync(join(dir, '.nojekyll'), '')
git('init', '-q', '-b', 'gh-pages')
git('add', '-A')
git('-c', `user.name=${name}`, '-c', `user.email=${email}`, 'commit', '-q', '-m', `Site from ${rev}`)
git('push', '-q', '--force', remote, 'gh-pages')
rmSync(dir, { recursive: true, force: true })
console.log('Published', rev)
