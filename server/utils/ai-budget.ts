import Decimal from 'decimal.js'
import { randomUUID } from 'node:crypto'
import db from './db'

export const MAX_INPUT_RESERVATION = 16000
export const MAX_OUTPUT_TOKENS = 1500
export const MAX_EVIDENCE_BYTES = 10000

// Compatible with the existing usage table and historical rows.
db.exec(`CREATE TABLE IF NOT EXISTS ai_usage (
 id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), model TEXT NOT NULL,
 usage_date TEXT NOT NULL, input_tokens INTEGER, output_tokens INTEGER,
 reserved_usd TEXT NOT NULL, cost_usd TEXT, status TEXT NOT NULL,
 duration_ms INTEGER, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
); CREATE INDEX IF NOT EXISTS idx_ai_usage_date ON ai_usage(usage_date);`)

type UsageRow = { user_id: number; cost_usd: string | null; reserved_usd: string; status: string; model: string }
function positiveSetting(name: string) {
  const value = process.env[name]
  if (!value) throw new Error('AI pricing or budget not configured')
  const amount = new Decimal(value)
  if (!amount.isFinite() || amount.lte(0)) throw new Error('Invalid AI budget configuration')
  return amount
}
function rates(model: string) {
  if (process.env.AI_PRICING_MODEL !== model) throw new Error('Pricing does not match AI model')
  return { input: positiveSetting('AI_INPUT_PRICE_PER_MILLION'), output: positiveSetting('AI_OUTPUT_PRICE_PER_MILLION') }
}
function dayKey() {
  const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date())
  return ['year','month','day'].map(k=>parts.find(p=>p.type===k)?.value).join('-')
}
export function reserveAIRequest(userId: number, model: string) {
  const rate = rates(model)
  const cap = positiveSetting('AI_DAILY_COST_CAP_USD')
  const reserved = rate.input.mul(MAX_INPUT_RESERVATION).plus(rate.output.mul(MAX_OUTPUT_TOKENS)).div(1000000)
  const day = dayKey()
  return db.transaction(() => {
    const rows = db.prepare('SELECT user_id,cost_usd,reserved_usd,status,model FROM ai_usage WHERE usage_date=?').all(day) as UsageRow[]
    if (rows.some(r=>r.status==='budget_overrun')) throw new Error('AI disabled for day after reservation overrun')
    if (rows.filter(r=>r.user_id===userId).length>=10) throw new Error('Daily user AI limit reached')
    const spent = rows.reduce((sum,r)=>sum.plus(r.cost_usd ?? r.reserved_usd),new Decimal(0))
    if (spent.plus(reserved).gt(cap)) throw new Error('Daily AI budget exhausted')
    const id=randomUUID()
    db.prepare("INSERT INTO ai_usage(id,user_id,model,usage_date,reserved_usd,status) VALUES(?,?,?,?,?,'reserved')").run(id,userId,model,day,reserved.toString())
    return id
  }).immediate()
}
export function finishAIRequest(id: string, inputTokens: number | null, outputTokens: number | null, durationMs: number, status: string) {
  return db.transaction(() => {
    const row=db.prepare('SELECT user_id,cost_usd,reserved_usd,status,model FROM ai_usage WHERE id=?').get(id) as UsageRow | undefined
    if (!row || row.status!=='reserved') throw new Error('AI reservation already settled or missing')
    let cost: string | null = null
    if (inputTokens!==null && outputTokens!==null && Number.isSafeInteger(inputTokens) && Number.isSafeInteger(outputTokens) && inputTokens>=0 && outputTokens>=0) {
      const rate=rates(row.model)
      cost=rate.input.mul(inputTokens).plus(rate.output.mul(outputTokens)).div(1000000).toString()
      if (inputTokens>MAX_INPUT_RESERVATION || outputTokens>MAX_OUTPUT_TOKENS || new Decimal(cost).gt(row.reserved_usd)) status='budget_overrun'
    } else if (status==='received') {
      status='usage_unknown'
    }
    db.prepare('UPDATE ai_usage SET input_tokens=?,output_tokens=?,cost_usd=?,duration_ms=?,status=? WHERE id=?').run(inputTokens,outputTokens,cost,durationMs,status,id)
    return cost
  }).immediate()
}
