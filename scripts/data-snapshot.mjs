import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { DatabaseSync, backup } from 'node:sqlite'

const dbName = 'procurement.sqlite'
const financialName = 'financial_data.json'

function verify(path) {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    const result = db.prepare('PRAGMA quick_check').all()
    if (result.length !== 1 || result[0].quick_check !== 'ok') throw new Error('SQLite integrity check failed.')
    if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'audit_logs'").get()) {
      throw new Error('The database is missing the application schema.')
    }
  } finally {
    db.close()
  }
}

async function main() {
  const [action, input, output, extra] = process.argv.slice(2)
  if (!['backup', 'restore'].includes(action) || !input || !output || extra) {
    throw new Error('Usage: node scripts/data-snapshot.mjs <backup|restore> <source-directory> <new-directory>')
  }
  const source = resolve(input)
  const target = resolve(output)
  const sourceDb = join(source, dbName)
  const targetDb = join(target, dbName)
  const financial = join(source, financialName)
  verify(sourceDb)
  if (existsSync(financial)) {
    const data = JSON.parse(readFileSync(financial, 'utf8'))
    if (data.schema_version !== 1 || !Array.isArray(data.products)) throw new Error('Unsupported financial snapshot format.')
  }

  mkdirSync(target, { mode: 0o700 })
  try {
    const db = new DatabaseSync(sourceDb, { readOnly: true })
    try {
      await backup(db, targetDb)
    } finally {
      db.close()
    }
    verify(targetDb)
    if (existsSync(financial)) copyFileSync(financial, join(target, financialName))
  } catch (error) {
    rmSync(target, { recursive: true, force: true })
    throw error
  }
  console.log(`${action === 'backup' ? 'Backup' : 'Restore'} verified at ${target}`)
}

try {
  await main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
