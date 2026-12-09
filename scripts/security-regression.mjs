import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, copyFile, rm, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import Database from 'better-sqlite3'
import bcrypt from 'bcryptjs'
import Decimal from 'decimal.js'

// Run from the Scenario 2 root, using a fresh copy of the local data.
const origin = 'http://127.0.0.1:3005'
// CI must use the generated fixture, never private project data.
if (process.env.CI === 'true' && !process.env.PCE_TEST_SOURCE) {
  throw new Error('CI requires PCE_TEST_SOURCE; run npm test to generate the fixture')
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
  try { await fetch(origin+'/api/health',{signal:AbortSignal.timeout(1000)}); throw new Error('Port 3005 is already in use; stop that server first') } catch(e){ if(e.message.startsWith('Port 3005')) throw e }
  dir=await mkdtemp(join(tmpdir(),'pce-api-test-'))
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
  child=spawn(process.execPath,[entry],{env:{...process.env,HOST:'127.0.0.1',PORT:'3005',NITRO_HOST:'127.0.0.1',NITRO_PORT:'3005',DATA_DIR:dir,APP_ORIGIN:origin,COOKIE_SECURE:'false',AI_ALLOW_EXTERNAL_DATA:'false',OPENAI_API_KEY:'',NODE_ENV:'production'},stdio:['ignore','ignore','ignore']})
  let ready=false
  for(let i=0;i<80;i++){if(child.exitCode!==null)throw new Error('Test server exited before startup');try{const h=await fetch(origin+'/api/health',{signal:AbortSignal.timeout(1000)});if(h.ok){ready=true;break}}catch { /* server not ready */ }await delay(250)}
  assert.ok(ready,'Isolated server failed to start')
  await check('health and security headers',async()=>{const {response,data}=await request('/api/health');assert.equal(data.ok,true);assert.equal(data.database_status,'connected');assert.ok(response.headers.get('x-request-id'));assert.equal(response.headers.get('x-frame-options'),'DENY');assert.equal(response.headers.get('x-content-type-options'),'nosniff');assert.ok(response.headers.get('content-security-policy'))})
  await check('anonymous workspace denied',()=>request('/api/workspace',{status:401}))
  await check('five test accounts sign in',async()=>{for(const a of Object.values(accounts)){const {response}=await request('/api/auth/login',{method:'POST',body:{email:a.email,password}});const header=response.headers.get('set-cookie');assert.ok(header);assert.match(header,/httponly/i);assert.match(header,/samesite=strict/i);a.cookie=header.split(';')[0]}})
  const auth=name=>({cookie:accounts[name].cookie})
  const workspace=async name=>(await request('/api/workspace',auth(name))).data
  const action=(name,body,status=200)=>request('/api/workspace',{...auth(name),method:'POST',body,status})
  const tag='Integration '+randomUUID()
  const submission={action:'submit',material_id:item.material_id,price:'17.12345678',currency:'MYR',price_per:100,effective_date:'2099-01-01',reason:tag}
  await check('supplier cannot access procurement',()=>request('/api/procurement/products',{...auth('supplier'),status:403}))
  await check('supplier cannot submit another supplier material',()=>action('supplier',{...submission,material_id:other.material_id},403))
  await check('invalid price rejected',()=>action('supplier',{...submission,price:'-1'},422))
  await check('missing reason rejected',()=>action('supplier',{...submission,reason:''},422))
  await check('cross-origin request rejected',()=>request('/api/workspace',{...auth('supplier'),method:'POST',body:submission,originHeader:'https://example.invalid',status:403}))
  let id, rejectedId
  await check('supplier creates pending submission',async()=>{await action('supplier',submission);const rows=(await workspace('supplier')).submissions;const row=rows.find(r=>r.reason===tag);assert.ok(row);assert.equal(row.status,'pending');id=row.id})
  await check('duplicate submission blocked',()=>action('supplier',submission,409))
  await check('other supplier cannot see submission',async()=>assert.ok(!(await workspace('other')).submissions.some(r=>r.id===id)))
  await check('procurement cannot see pending submission',async()=>assert.ok(!(await workspace('procurement')).submissions.some(r=>r.id===id)))
  await check('supplier cannot approve own submission',()=>action('supplier',{action:'review',id,decision:'approved',reason:'Test review'},403))
  await check('manager approves with reason',async()=>{await action('manager',{action:'review',id,decision:'approved',reason:'Test review'});assert.equal((await workspace('procurement')).submissions.find(r=>r.id===id)?.status,'approved')})
  await check('repeat review blocked',()=>action('manager',{action:'review',id,decision:'rejected',reason:'Test repeat'},409))
  await check('manager rejects second submission',async()=>{await action('supplier',{...submission,price:'18.12345678',reason:tag+' rejection'});rejectedId=(await workspace('supplier')).submissions.find(r=>r.reason===tag+' rejection').id;await action('manager',{action:'review',id:rejectedId,decision:'rejected',reason:'Test rejection'});assert.equal((await workspace('supplier')).submissions.find(r=>r.id===rejectedId)?.status,'rejected');assert.ok(!(await workspace('procurement')).submissions.some(r=>r.id===rejectedId))})
  await check('approved CSV contains approved but not rejected test record',async()=>{const {data}=await request('/api/workspace/export',auth('procurement'));assert.ok(data.includes(tag));assert.ok(!data.includes(tag+' rejection'))})
  await check('actual re-cost API and totals',async()=>{const {data:r}=await request('/api/procurement/recost?product_id=200007&as_of=2026-12-01',auth('procurement'));assert.equal(r.baseline_verified,true);assert.equal(r.historical_cost,'45.6603');assert.equal(r.current_sap_cost,'48.1082');assert.equal(new Decimal(r.recosted_cost).minus(r.current_sap_cost).toFixed(4),r.difference_from_sap);assert.equal(r.components.reduce((sum,c)=>sum.plus(c.recosted_cost),new Decimal(0)).toFixed(4),r.recosted_cost);assert.ok(!r.components.some(c=>c.applied_submissions.some(s=>s.submission_id===id)));console.log('  Steam iron re-cost:',r.recosted_cost,'MYR; applied:',r.applied_submission_count)})
  await check('local explanation without external AI',async()=>{const {data}=await request('/api/procurement/explain',{...auth('procurement'),method:'POST',body:{product_id:'200007',as_of:'2026-12-01',use_ai:true}});assert.equal(data.mode,'local');assert.ok(data.summary)})
  await check('actual audit history is append-only',()=>{const audit=db.prepare('SELECT id FROM audit_logs WHERE entity=? AND entity_id=? LIMIT 1').get('submission',String(id));assert.ok(audit);assert.throws(()=>db.prepare('UPDATE audit_logs SET action=? WHERE id=?').run('tampered',audit.id));assert.throws(()=>db.prepare('DELETE FROM audit_logs WHERE id=?').run(audit.id))})
  await check('admin disables test account and revokes session',async()=>{await action('admin',{action:'disable_user',id:accounts.other.id});await request('/api/workspace',{...auth('other'),status:401})})
  await check('20 simultaneous re-cost requests',async()=>{const durations=await Promise.all(Array.from({length:20},async()=>{const start=performance.now();await request('/api/procurement/recost?product_id=200007&as_of=2026-12-01',auth('procurement'));return performance.now()-start}));durations.sort((a,b)=>a-b);const p95=durations[Math.ceil(durations.length*.95)-1];console.log(`  20 concurrent requests, p95=${p95.toFixed(1)} ms, max=${durations.at(-1).toFixed(1)} ms`);assert.ok(p95<1000,'p95 exceeded 1 second')})
  await check('oversized JSON rejected before validation',()=>request('/api/workspace',{...auth('supplier'),method:'POST',body:{reason:'x'.repeat(66000)},status:413}))
  await check('non-JSON body rejected',async()=>{
    const r=await fetch(origin+'/api/workspace',{method:'POST',headers:{Origin:origin,Cookie:accounts.supplier.cookie,'Content-Type':'text/plain'},body:'test',signal:AbortSignal.timeout(5000)})
    assert.equal(r.status,415)
  })
  await check('compressed body rejected',async()=>{
    const r=await fetch(origin+'/api/workspace',{method:'POST',headers:{Origin:origin,Cookie:accounts.supplier.cookie,'Content-Type':'application/json','Content-Encoding':'gzip'},body:'{}',signal:AbortSignal.timeout(5000)})
    assert.equal(r.status,415)
  })
  await check('chunked request body rejected',async()=>{
    const {request: httpRequest}=await import('node:http')
    const status=await new Promise((resolve,reject)=>{
      const req=httpRequest(origin+'/api/workspace',{method:'POST',headers:{Origin:origin,Cookie:accounts.supplier.cookie,'Content-Type':'application/json','Transfer-Encoding':'chunked'}},res=>{res.resume();resolve(res.statusCode)})
      req.on('error',reject);req.setTimeout(5000,()=>req.destroy(new Error('timeout')));req.write('{}');req.end()
    })
    assert.equal(status,411)
  })
  await check('five failed logins lock the account',async()=>{
    for(let i=0;i<5;i++) {
      const r=await fetch(origin+'/api/auth/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({email:accounts.procurement.email,password:'incorrect-test-password'}),signal:AbortSignal.timeout(10000)})
      await r.text();assert.ok([400,401,403,423].includes(r.status),`Unexpected login response: ${r.status}`)
    }
    const row=db.prepare('SELECT failed_attempts,locked_until FROM users WHERE id=?').get(accounts.procurement.id)
    assert.ok(row.locked_until && Date.parse(row.locked_until)>Date.now(),'Account was not locked')
  })
  await check('login rate limit blocks the eleventh attempt',async()=>{
    const r=await fetch(origin+'/api/auth/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({email:accounts.procurement.email,password}),signal:AbortSignal.timeout(5000)})
    await r.text();assert.equal(r.status,429)
  })
  await check('API rate limit returns 429 and Retry-After',async()=>{
    let blocked=false
    for(let i=0;i<125;i++) {
      const r=await fetch(origin+'/api/health',{signal:AbortSignal.timeout(5000)})
      await r.text()
      if(r.status===429){assert.ok(Number(r.headers.get('retry-after'))>0);blocked=true;break}
      assert.equal(r.status,200)
    }
    assert.ok(blocked,'Expected API rate limit')
  })
  console.log(`SUCCESS: ${passed} checks passed. Original database untouched by test writes.`)
}
try{await main()}catch(e){console.error(`FAIL after ${passed} passed checks:`,e.message);process.exitCode=1}finally{if(child&&child.exitCode===null){const closed=new Promise(r=>child.once('exit',r));child.kill();await Promise.race([closed,delay(3000)])}if(db)db.close();if(original)original.close();if(dir)await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>console.error('Could not remove temporary test data; remove it manually:',dir))}
