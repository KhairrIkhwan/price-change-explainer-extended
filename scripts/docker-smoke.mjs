import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'

const project = process.argv[2] || 'pce-ci'
const compose = (...args) => execFileSync('docker', ['compose', '-p', project, ...args], { encoding: 'utf8' }).trim()
const inside = (...args) => compose('exec', '-T', 'procurement', ...args)
const origin = 'http://127.0.0.1:3001'
const url = path => `${origin}/api/${path}`
const json = { 'Content-Type': 'application/json', Origin: origin, Connection: 'close' }

async function get(path, cookie) {
  const headers = new Headers({ Connection: 'close' })
  if (cookie) headers.set('Cookie', cookie)
  const response = await fetch(url(path), { headers, signal: AbortSignal.timeout(5000) })
  assert.equal(response.status, 200, path)
  return response.json()
}

assert.equal((await get('health')).database_status, 'connected')
assert.deepEqual(await get('workspace/setup-status'), { needsAdmin: true, terminalSetup: true })
assert.equal(inside('id', '-un'), 'node')

const details = { name: 'Docker Test Administrator', email: 'docker-ci@example.invalid', password: `Docker-ci-${randomUUID()}` }
const code = `
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const response = await fetch('http://127.0.0.1:3001/api/setup/admin', {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: input,
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw new Error('Loopback setup returned HTTP ' + response.status);
`
execFileSync('docker', ['compose', '-p', project, 'exec', '-T', 'procurement', 'node', '-e', code], {
  input: JSON.stringify(details), stdio: ['pipe', 'inherit', 'inherit']
})

async function assertLogin() {
  const login = await fetch(url('auth/login'), { method: 'POST', headers: json,
    body: JSON.stringify({ email: details.email, password: details.password }), signal: AbortSignal.timeout(10000) })
  assert.equal(login.status, 200, 'administrator login')
  const cookie = login.headers.getSetCookie()[0]?.split(';')[0]
  assert.ok(cookie)
  const workspace = await get('workspace', cookie)
  assert.equal(workspace.user.email, details.email)
  assert.equal(workspace.user.role, 'admin')
}

await assertLogin()
assert.match(inside('node', 'scripts/data-snapshot.mjs', 'backup', '/app/data', '/tmp/snapshot'), /Backup verified/)
assert.match(inside('node', 'scripts/data-snapshot.mjs', 'restore', '/tmp/snapshot', '/tmp/restored'), /Restore verified/)
assert.equal(inside('node', '-e', "const {DatabaseSync}=require('node:sqlite'); const db=new DatabaseSync('/tmp/restored/procurement.sqlite',{readOnly:true}); console.log(db.prepare('SELECT email FROM users').get().email)"), details.email)

compose('up', '-d', '--force-recreate', '--no-build', '--wait', '--wait-timeout', '90')
assert.deepEqual(await get('workspace/setup-status'), { needsAdmin: false, terminalSetup: true })
await assertLogin()
console.log('PASS health, non-root runtime, first administrator, login, SQLite backup and restore, and named-volume persistence after container replacement.')
