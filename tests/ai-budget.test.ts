import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import db from '../server/utils/db'
import { reserveAIRequest, finishAIRequest } from '../server/utils/ai-budget'
import { canRetryAI } from '../server/utils/ai-retry'

// Use the production budget module against a private in-memory SQLite connection.
vi.mock('../server/utils/db', async () => {
  const { default: DB } = await import('better-sqlite3')
  const db = new DB(':memory:')
  db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY); INSERT INTO users VALUES(1),(2);')
  db.pragma('foreign_keys = ON')
  return { default: db }
})

const model='test-model'
const config={AI_PRICING_MODEL:model,AI_INPUT_PRICE_PER_MILLION:'0.10',AI_OUTPUT_PRICE_PER_MILLION:'0.50',AI_DAILY_COST_CAP_USD:'1.00'}
beforeEach(()=>{
  db.exec('DELETE FROM ai_usage')
  for(const [key,value] of Object.entries(config)) vi.stubEnv(key,value)
})
afterAll(()=>{vi.unstubAllEnvs();db.close()})
const reserve=(id=1)=>reserveAIRequest(id,model)
const row=(id:string)=>db.prepare('SELECT * FROM ai_usage WHERE id=?').get(id) as { status:string; cost_usd:string|null; reserved_usd:string }

describe('Production AI budget and retry controls',()=>{
  it('records exact decimal usage and cost',()=>{
    const id=reserve()
    expect(row(id).reserved_usd).toBe('0.00235')
    expect(finishAIRequest(id,1124,612,6154,'received')).toBe('0.0004184')
    expect(row(id).status).toBe('received')
  })
  it('enforces ten attempts per user per day from persisted rows',()=>{
    for(let i=0;i<10;i++) reserve()
    expect(()=>reserve()).toThrow('Daily user AI limit')
    expect(()=>reserve(2)).not.toThrow()
  })
  it('blocks a reservation exceeding the shared daily cap',()=>{
    vi.stubEnv('AI_DAILY_COST_CAP_USD','0.003')
    reserve()
    expect(()=>reserve(2)).toThrow('Daily AI budget exhausted')
  })
  it('releases unused reserved value after known usage',()=>{
    vi.stubEnv('AI_DAILY_COST_CAP_USD','0.003')
    finishAIRequest(reserve(),1124,612,6154,'received')
    expect(()=>reserve(2)).not.toThrow()
  })
  it('retains conservative reservation when usage is unknown',()=>{
    vi.stubEnv('AI_DAILY_COST_CAP_USD','0.003')
    const id=reserve();finishAIRequest(id,null,null,1000,'failed_or_unknown')
    expect(row(id).cost_usd).toBeNull()
    expect(()=>reserve(2)).toThrow('Daily AI budget exhausted')
  })
  it('fails closed when provider usage is missing',()=>{
    const id=reserve();finishAIRequest(id,null,null,1000,'received')
    expect(row(id).status).toBe('usage_unknown')
  })
  it('prevents settling a reservation twice',()=>{
    const id=reserve();finishAIRequest(id,1,1,10,'received')
    expect(()=>finishAIRequest(id,1,1,10,'received')).toThrow()
  })
  it('blocks further calls after an unexpected token overrun',()=>{
    const id=reserve();finishAIRequest(id,16001,1500,10,'received')
    expect(row(id).status).toBe('budget_overrun')
    expect(()=>reserve(2)).toThrow('reservation overrun')
  })
  it('rejects missing or mismatched pricing',()=>{
    vi.stubEnv('AI_PRICING_MODEL','wrong');expect(()=>reserve()).toThrow()
    vi.stubEnv('AI_PRICING_MODEL',model);vi.stubEnv('AI_INPUT_PRICE_PER_MILLION','');expect(()=>reserve()).toThrow()
  })
  it('allows just one explicit 429 retry with enough time remaining',()=>{
    expect(canRetryAI({status:429},0,2000)).toBe(true)
    expect(canRetryAI({status:429},1,2000)).toBe(false)
    expect(canRetryAI({status:429},0,100)).toBe(false)
  })
  it('does not retry ambiguous timeout or server failures',()=>{
    expect(canRetryAI(new Error('timeout'),0,2000)).toBe(false)
    expect(canRetryAI({status:500},0,2000)).toBe(false)
  })
})
