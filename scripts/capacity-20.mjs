import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID, createHash } from 'node:crypto'
import { mkdtemp, copyFile, rm, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import Database from 'better-sqlite3'

// Run from the Scenario 2 root, using a fresh copy of the local data.
const origin = 'http://127.0.0.1:3004'
if (process.env.CI === 'true' && !process.env.PCE_TEST_SOURCE) {
  throw new Error('CI capacity tests need an isolated fixture directory.')
}
const source = resolve(process.env.PCE_TEST_SOURCE || '.data')
const entry = resolve('.output/server/index.mjs')
let dir, child, db, original, passed = 0
const check = (name, fn) => { return Promise.resolve().then(fn).then(() => { passed++; console.log(`PASS ${name}`) }) }
async function request(path, { method='GET', body, cookie, status=200, originHeader=origin }={}) {
  const headers = { Origin: originHeader }
  if (cookie) headers.Cookie = cookie
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const response = await fetch(origin+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)})
  const text = await response.text()
  assert.equal(response.status,status,`${method} ${path}: expected ${status}, received ${response.status}`)
  return { response, data: response.headers.get('content-type')?.includes('json')?JSON.parse(text):text }
}
async function main(){
  await access(entry)
  await access(join(source,'financial_data.json'))
  // Do not accidentally run against an existing server.
  try { await fetch(origin+'/api/health',{signal:AbortSignal.timeout(1000)}); throw new Error('Port 3004 is already in use; stop that server first') } catch(e){ if(e.message.startsWith('Port 3004')) throw e }
  dir=await mkdtemp(join(tmpdir(),'pce-api-test-'))
  original=new Database(join(source,'procurement.sqlite'),{readonly:true,fileMustExist:true})
  await original.backup(join(dir,'procurement.sqlite')); original.close(); original=undefined
  await copyFile(join(source,'financial_data.json'),join(dir,'financial_data.json'))
  db=new Database(join(dir,'procurement.sqlite'),{fileMustExist:true})
  db.pragma('foreign_keys = ON')
  const accounts=[]
  const insertUser=db.prepare('INSERT INTO users(name,email,password_hash,role,supplier_id) VALUES(?,?,?,?,NULL)')
  const insertSession=db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)')
  for(let i=0;i<20;i++) {
    const email=`capacity-${randomUUID()}@example.invalid`
    const id=Number(insertUser.run('Capacity test',email,'disabled-test-password','procurement').lastInsertRowid)
    const token=randomUUID()+randomUUID()
    insertSession.run(createHash('sha256').update(token).digest('hex'),id,new Date(Date.now()+3600000).toISOString())
    accounts.push({id,cookie:`pce_session=${token}`})
  }
  child=spawn(process.execPath,[entry],{env:{...process.env,HOST:'127.0.0.1',PORT:'3004',NITRO_HOST:'127.0.0.1',NITRO_PORT:'3004',DATA_DIR:dir,APP_ORIGIN:origin,COOKIE_SECURE:'false',AI_ALLOW_EXTERNAL_DATA:'false',OPENAI_API_KEY:'',NODE_ENV:'production'},stdio:['ignore','ignore','ignore']})
  let ready=false
  for(let i=0;i<80;i++){if(child.exitCode!==null)throw new Error('Test server exited before startup');try{const h=await fetch(origin+'/api/health',{signal:AbortSignal.timeout(1000)});if(h.ok){ready=true;break}}catch { /* server not ready */ }await delay(250)}
  assert.ok(ready,'Isolated server failed to start')
  await check('20 distinct authenticated sessions',async()=>{
    const identities=await Promise.all(accounts.map(async a=>{
      const {data}=await request('/api/auth/me',{cookie:a.cookie})
      const id=data.user?.id??data.id
      assert.equal(id,a.id)
      return id
    }))
    assert.equal(new Set(identities).size,20)
  })
  await check('20 users, three concurrent re-cost rounds',async()=>{
    const durations=[]
    for(let round=0;round<3;round++) {
      await Promise.all(accounts.map(async a=>{
        const start=performance.now()
        const {data}=await request('/api/procurement/recost?product_id=200007&as_of=2026-12-01',{cookie:a.cookie})
        assert.equal(data.baseline_verified,true)
        durations.push(performance.now()-start)
      }))
    }
    durations.sort((a,b)=>a-b)
    const p95=durations[Math.ceil(durations.length*.95)-1]
    console.log(JSON.stringify({users:20,requests:durations.length,p95_ms:p95,max_ms:durations.at(-1),target_ms:1000},null,2))
    assert.ok(p95<1000,'p95 exceeded target')
  })
  console.log('SUCCESS: distinct-user API capacity checks passed. Sessions seeded in temporary database; login throughput and browser rendering not measured.')
}
try{await main()}catch(e){console.error(`FAIL after ${passed} passed checks:`,e.message);process.exitCode=1}finally{if(child&&child.exitCode===null){const closed=new Promise(r=>child.once('exit',r));child.kill();await Promise.race([closed,delay(3000)])}if(db)db.close();if(original)original.close();if(dir)await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>console.error('Could not remove temporary test data; remove it manually:',dir))}
