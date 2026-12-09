import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, copyFile, rm, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import Database from 'better-sqlite3'
import bcrypt from 'bcryptjs'

// Run from the Scenario 2 root, using a fresh copy of the local data.
const origin = 'http://127.0.0.1:3003'
// CI must use the generated fixture, never private project data.
if (process.env.CI === 'true' && !process.env.PCE_TEST_SOURCE) {
  throw new Error('CI requires PCE_TEST_SOURCE; run npm test to generate the fixture')
}
const source = resolve(process.env.PCE_TEST_SOURCE || '.data')
const entry = resolve('.output/server/index.mjs')
let dir, child, db, original
async function main(){
  await access(entry)
  await access(join(source,'financial_data.json'))
  // Do not accidentally run against an existing server.
  try { await fetch(origin+'/api/health',{signal:AbortSignal.timeout(1000)}); throw new Error('Port 3003 is already in use; stop that server first') } catch(e){ if(e.message.startsWith('Port 3003')) throw e }
  dir=await mkdtemp(join(tmpdir(),'pce-browser-test-'))
  original=new Database(join(source,'procurement.sqlite'),{readonly:true,fileMustExist:true})
  await original.backup(join(dir,'procurement.sqlite')); original.close(); original=undefined
  await copyFile(join(source,'financial_data.json'),join(dir,'financial_data.json'))
  db=new Database(join(dir,'procurement.sqlite'),{fileMustExist:true})
  db.pragma('foreign_keys = ON')
  const item=db.prepare('SELECT supplier_id,material_id FROM supplier_items ORDER BY supplier_id,material_id LIMIT 1').get()
  assert.ok(item,'Import supplier catalog first')
  const other=db.prepare('SELECT supplier_id,material_id FROM supplier_items s WHERE supplier_id<>? AND NOT EXISTS(SELECT 1 FROM supplier_items t WHERE t.supplier_id=? AND t.material_id=s.material_id) LIMIT 1').get(item.supplier_id,item.supplier_id)
  assert.ok(other,'Need two suppliers with a distinct assigned material')
  const password='Test-'+randomUUID()
  const hash=bcrypt.hashSync(password,12)
  const accounts={}
  for(const [name,role,supplier] of [['supplier','supplier',item.supplier_id],['other','supplier',other.supplier_id],['manager','item_manager',null],['procurement','procurement',null],['admin','admin',null]]){
    const email=`test-${name}-${randomUUID()}@example.invalid`
    const id=Number(db.prepare('INSERT INTO users(name,email,password_hash,role,supplier_id) VALUES(?,?,?,?,?)').run('Integration test '+name,email,hash,role,supplier).lastInsertRowid)
    accounts[name]={email,id}
  }
  child=spawn(process.execPath,[entry],{env:{...process.env,HOST:'127.0.0.1',PORT:'3003',NITRO_HOST:'127.0.0.1',NITRO_PORT:'3003',DATA_DIR:dir,APP_ORIGIN:origin,COOKIE_SECURE:'false',AI_ALLOW_EXTERNAL_DATA:'false',OPENAI_API_KEY:'',NODE_ENV:'production'},stdio:['ignore','ignore','ignore']})
  let ready=false
  for(let i=0;i<80;i++){if(child.exitCode!==null)throw new Error('Test server exited before startup');try{const h=await fetch(origin+'/api/health',{signal:AbortSignal.timeout(1000)});if(h.ok){ready=true;break}}catch{}await delay(250)}
  assert.ok(ready,'Isolated server failed to start')
  const browser = spawn(process.execPath, [resolve('node_modules/@playwright/test/cli.js'), 'test', '--config=playwright.config.ts'], {
    env: {...process.env, PCE_TEST_ORIGIN: origin, PCE_TEST_ACCOUNTS: JSON.stringify(accounts), PCE_TEST_PASSWORD: password, PCE_TEST_ITEM: item.material_id}, stdio:'inherit'
  })
  const code = await new Promise((resolve, reject) => { browser.once('error', reject); browser.once('exit', resolve) })
  assert.equal(code, 0, 'Browser tests failed')
}
try { await main() } catch(e) { console.error(e.message); process.exitCode=1 } finally { if(child&&child.exitCode===null){const closed=new Promise(r=>child.once('exit',r));child.kill();await Promise.race([closed,delay(3000)])}if(db)db.close();if(original)original.close();if(dir)await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>console.error('Remove temporary test data manually:',dir)) }
