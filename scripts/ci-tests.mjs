import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import Database from 'better-sqlite3'

// Invented fixture: identifiers and numeric targets intentionally match the regression assertions.
// No original SAP files, supplier names, accounts or private database are read.
const component = { component_id:'CI-M1', component_description:'Fictional component', unit:'EA', historical_quantity:'1', current_quantity:'1', historical_cost:'45.6603', current_cost:'48.1082', historical_sources:[{source_file:'synthetic-historical.csv',source_row:2}], current_sources:[{source_file:'synthetic-current.csv',source_row:2}] }
const financial = {schema_version:1,analysis_date:'2026-12-01', imported_at:new Date().toISOString(), products:[{product_id:'200007',product_description:'Fictional CI product',historical_material_cost:'45.6603',current_material_cost:'48.1082',components:[component]}],bom:[],costed_bom:[{product_id:'200007',component_id:'CI-M1',unit:'EA',quantity:'1',unit_cost:'48.10820',extended_cost:'48.1082',currency:'MYR'}],price_conditions:[{material_id:'CI-M1',vendor_id:'CI-S1',vendor_name:'Fictional supplier A',valid_from:'2026-01-01',valid_to:'2026-12-31',net_price:'48108.20',price_per:1000,currency:'MYR',unit:'EA'}],exchange_rates:[],vendors:[{id:'CI-S1',name:'Fictional supplier A'},{id:'CI-S2',name:'Fictional supplier B'}],materials:[{id:'CI-M1',description:'Fictional component',unit:'EA'},{id:'CI-M2',description:'Fictional spare',unit:'EA'}]}
const dir = await mkdtemp(join(tmpdir(),'pce-ci-'))
const origin='http://127.0.0.1:3015'
const env={...process.env,DATA_DIR:dir,PCE_TEST_SOURCE:dir,AI_ALLOW_EXTERNAL_DATA:'false',OPENAI_API_KEY:'',COOKIE_SECURE:'false',NODE_ENV:'production'}
let server
function run(args, extra={}) {
  return new Promise((resolveRun,reject)=>{
    const p=spawn(process.execPath,args,{env:{...env,...extra},stdio:'inherit'})
    p.once('error',reject);p.once('exit',code=>code===0?resolveRun():reject(new Error(`${args.join(' ')} exited ${code}`)))
  })
}
async function stop(){
  if(server && server.exitCode===null && server.signalCode===null){const done=new Promise(r=>server.once('exit',r));server.kill();await done}
  server=undefined
}
try {
  assert.ok(process.env.npm_execpath,'Run through npm test')
  await run([process.env.npm_execpath,'run','test:unit'])
  await run([process.env.npm_execpath,'run','build'],{NODE_ENV:'production'})
  await writeFile(join(dir,'financial_data.json'),JSON.stringify(financial))
  // Let the actual application initialize its own schema, rather than copying a test schema.
  try {await fetch(origin+'/api/health',{signal:AbortSignal.timeout(1000)});throw new Error('Port 3015 already occupied')} catch(e){if(e.message==='Port 3015 already occupied')throw e}
  server=spawn(process.execPath,[resolve('.output/server/index.mjs')],{env:{...env,HOST:'127.0.0.1',PORT:'3015',NITRO_HOST:'127.0.0.1',NITRO_PORT:'3015',APP_ORIGIN:origin},stdio:'inherit'})
  let ready=false
  for(let i=0;i<80;i++){
    if(server.exitCode!==null)throw new Error('Fixture server exited')
    try {if((await fetch(origin+'/api/health',{signal:AbortSignal.timeout(1000)})).ok){ready=true;break}}catch { /* startup */ }
    await delay(250)
  }
  assert.ok(ready,'Fixture server unavailable')
  await stop()
  const db=new Database(join(dir,'procurement.sqlite'),{fileMustExist:true})
  try {
    db.pragma('foreign_keys=ON')
    db.transaction(()=>{
      const supplier=db.prepare('INSERT INTO suppliers(id,name) VALUES(?,?)')
      supplier.run('CI-S1','Fictional supplier A');supplier.run('CI-S2','Fictional supplier B')
      const material=db.prepare('INSERT INTO materials(id,description,unit) VALUES(?,?,?)')
      material.run('CI-M1','Fictional component','EA');material.run('CI-M2','Fictional spare','EA')
      const link=db.prepare('INSERT INTO supplier_items(supplier_id,material_id) VALUES(?,?)')
      link.run('CI-S1','CI-M1');link.run('CI-S2','CI-M2')
      const user=db.prepare('INSERT INTO users(name,email,password_hash,role,supplier_id,active) VALUES(?,?,?,?,?,0)')
      const s=user.run('CI fixture supplier',`${randomUUID()}@example.invalid`,'disabled-fixture','supplier','CI-S1').lastInsertRowid
      const m=user.run('CI fixture manager',`${randomUUID()}@example.invalid`,'disabled-fixture','item_manager',null).lastInsertRowid
      db.prepare('INSERT INTO submissions(supplier_id,material_id,submitted_by,price,currency,price_per,effective_date,reason,status,reviewed_by,review_reason,reviewed_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run('CI-S1','CI-M1',s,'48664.80','MYR',1000,'2026-12-01','Fictional fixture reason','approved',m,'Fixture approval','2026-12-01T00:00:00Z')
    })()
  } finally {db.close()}
  console.log('PASS synthetic fixture initialized using production schema')
  await run(['scripts/security-regression.mjs'])
  await run(['scripts/browser-regression.mjs'])
  await run(['scripts/capacity-20.mjs'])
  console.log('SUCCESS: clean-data CI unit, security/API, browser and capacity tests passed')
} finally {await stop();await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
