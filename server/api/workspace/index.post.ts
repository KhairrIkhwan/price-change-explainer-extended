import { z } from 'zod'
import Decimal from 'decimal.js'
import db from '../../utils/db'
import { requireUser, hashPassword } from '../../utils/auth'
import { writeAudit } from '../../utils/audit'
const role = z.enum(['admin','supplier','item_manager','procurement'])
const schema = z.discriminatedUnion('action',[
 z.object({action:z.literal('create_user'),name:z.string().trim().min(2).max(100),email:z.string().trim().email().max(254),password:z.string().min(12).refine(s=>Buffer.byteLength(s)<=72),role,supplier_id:z.string().max(30).optional()}),
 z.object({action:z.literal('disable_user'),id:z.number().int().positive()}),
 z.object({action:z.literal('submit'),material_id:z.string().min(1).max(30),price:z.string().regex(/^\d{1,12}(\.\d{1,8})?$/).refine(s=>new Decimal(s).gt(0)),currency:z.string().regex(/^[A-Z]{3}$/),price_per:z.union([z.literal(1),z.literal(100),z.literal(1000)]),effective_date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const d=new Date(s);return !isNaN(+d)&&d.toISOString().slice(0,10)===s}),reason:z.string().trim().min(1).max(2000)}),
 z.object({action:z.literal('review'),id:z.number().int().positive(),decision:z.enum(['approved','rejected']),reason:z.string().trim().min(1).max(2000)})
])
function fail(code:number,message:string):never {throw createError({statusCode:code,statusMessage:message})}
export default defineEventHandler(async event=>{
 const origin=getHeader(event,'origin'); const host=getHeader(event,'host')
 if(origin && origin!==`http://${host}` && origin!==`https://${host}`) fail(403,'Invalid origin')
 const parsed=schema.safeParse(await readBody(event)); if(!parsed.success) fail(422,'Invalid input; check required fields')
 const data=parsed.data
 try {return db.transaction(()=>{
 if(data.action==='create_user'){
 const u=requireUser(event,['admin']); const sid=data.role==='supplier'?data.supplier_id:null
 if(data.role==='supplier'&&(!sid||!db.prepare('SELECT id FROM suppliers WHERE id=?').get(sid))) fail(422,'Select a valid supplier')
 const r=db.prepare('INSERT INTO users(name,email,password_hash,role,supplier_id) VALUES(?,?,?,?,?)').run(data.name,data.email.toLowerCase(),hashPassword(data.password),data.role,sid)
 writeAudit(u.id,'ACCOUNT_CREATED','user',String(r.lastInsertRowid),null,{role:data.role,supplier_id:sid});return {ok:true}
 }
 if(data.action==='disable_user'){
 const u=requireUser(event,['admin']);if(u.id===data.id)fail(422,'Cannot disable your own account')
 const r=db.prepare('UPDATE users SET active=0 WHERE id=? AND active=1').run(data.id);if(!r.changes)fail(404,'Active account not found')
 db.prepare('DELETE FROM sessions WHERE user_id=?').run(data.id);writeAudit(u.id,'ACCOUNT_DISABLED','user',String(data.id),{active:1},{active:0});return {ok:true}
 }
 if(data.action==='submit'){
 const u=requireUser(event,['supplier']);if(!db.prepare('SELECT 1 FROM supplier_items WHERE supplier_id=? AND material_id=?').get(u.supplier_id,data.material_id))fail(403,'Item not assigned to your supplier')
 const price=new Decimal(data.price).toFixed();const r=db.prepare('INSERT INTO submissions(supplier_id,material_id,submitted_by,price,currency,price_per,effective_date,reason) VALUES(?,?,?,?,?,?,?,?)').run(u.supplier_id,data.material_id,u.id,price,data.currency,data.price_per,data.effective_date,data.reason)
 writeAudit(u.id,'SUBMITTED','submission',String(r.lastInsertRowid),null,{...data,price,supplier_id:u.supplier_id},data.reason);return {ok:true}
 }
 const u=requireUser(event,['item_manager']);const old=db.prepare('SELECT * FROM submissions WHERE id=?').get(data.id);if(!old)fail(404,'Submission not found')
 const r=db.prepare("UPDATE submissions SET status=?,reviewed_by=?,review_reason=?,reviewed_at=? WHERE id=? AND status='pending'").run(data.decision,u.id,data.reason,new Date().toISOString(),data.id);if(!r.changes)fail(409,'Already reviewed')
 writeAudit(u.id,data.decision.toUpperCase(),'submission',String(data.id),old,{status:data.decision},data.reason);return {ok:true}
 }) .immediate()}catch(e:any){if(String(e.code||'').startsWith('SQLITE_CONSTRAINT'))fail(409,'Duplicate or conflicting record');throw e}
})
