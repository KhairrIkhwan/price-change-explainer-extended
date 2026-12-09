import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { Writable } from 'node:stream'

async function main() {
  if (!stdin.isTTY || !stdout.isTTY) throw new Error('Run this command in an interactive terminal.')
  const origin = `http://127.0.0.1:${process.env.PORT || 3001}`
  const status = await fetch(`${origin}/api/workspace/setup-status`, { signal: AbortSignal.timeout(5000) })
  if (!status.ok) throw new Error('Could not check setup status. Confirm the application is running.')
  if (!(await status.json()).needsAdmin) throw new Error('Initial setup is already complete.')

  let hide = false
  const output = new Writable({
    write(chunk, encoding, done) {
      if (hide) done()
      else stdout.write(chunk, encoding, done)
    }
  })
  output.columns = stdout.columns
  const input = createInterface({ input: stdin, output, terminal: true, historySize: 0 })
  const cancel = new AbortController()
  input.on('SIGINT', () => cancel.abort())
  const ask = label => input.question(label, { signal: cancel.signal })
  const secret = async label => {
    stdout.write(label)
    hide = true
    try {
      return await ask('')
    } finally {
      hide = false
      stdout.write('\n')
    }
  }
  let details
  try {
    const name = await ask('Administrator name: ')
    const email = await ask('Administrator email: ')
    const password = await secret('Password (12+ characters): ')
    if (password !== await secret('Confirm password: ')) throw new Error('Passwords must match.')
    details = { name, email, password }
  } finally {
    input.close()
  }

  const response = await fetch(`${origin}/api/setup/admin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(details),
    signal: AbortSignal.timeout(10000)
  })
  if (response.status === 422) throw new Error('Use a valid name, email and password of at least 12 characters and at most 72 UTF-8 bytes.')
  if (response.status === 409) throw new Error('Initial setup is already complete.')
  if (!response.ok) throw new Error(`Administrator setup failed (HTTP ${response.status}).`)
  console.log('Administrator created. Open the application and sign in.')
}

try {
  await main()
} catch (error) {
  console.error(error.name === 'AbortError' ? 'Setup cancelled.' : error.message)
  process.exitCode = 1
}
