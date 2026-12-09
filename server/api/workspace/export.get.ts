import db from '../../utils/db'
import { requireUser } from '../../utils/auth'
export default defineEventHandler(event=>{
 requireUser(event,['item_manager','procurement'])
 const rows=db.prepare("SELECT id,supplier_id,material_id,price,currency,price_per,effective_date,reason,review_reason FROM submissions WHERE status='approved' ORDER BY id").all() as Record<string,unknown>[]
 const keys=['id','supplier_id','material_id','price','currency','price_per','effective_date','reason','review_reason']
 const cell=(v:unknown)=>{let s=String(v??'');if(/^[\s]*[=+\-@]|^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
 setHeader(event,'Content-Type','text/csv; charset=utf-8');setHeader(event,'Content-Disposition','attachment; filename="approved_prices.csv"');setHeader(event,'Cache-Control','no-store')
 return '\ufeff'+[keys.join(','),...rows.map(r=>keys.map(k=>cell(r[k])).join(','))].join('\r\n')
})
