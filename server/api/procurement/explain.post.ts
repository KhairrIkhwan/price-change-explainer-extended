import { z } from 'zod'
import OpenAI from 'openai'
import db from '../../utils/db'
import { requireUser } from '../../utils/auth'
import { recostProduct } from '../../utils/recost'
import { getFinancialData } from '../../utils/financial'
import { writeAudit } from '../../utils/audit'
import { reserveAIRequest, finishAIRequest, MAX_EVIDENCE_BYTES, MAX_OUTPUT_TOKENS } from '../../utils/ai-budget'
import { buildExplanation, renderExplanation, PROMPT, PROMPT_VERSION } from '../../utils/explanation'

import { canRetryAI } from '../../utils/ai-retry'
import { setTimeout as delay } from 'node:timers/promises'

const schema = z.object({ product_id: z.string().min(1).max(30), as_of: z.string().date(), use_ai: z.boolean().default(false) })
export default defineEventHandler(async (event) => {
  const user = requireUser(event, ['procurement'])
  const parsed = schema.safeParse(await readBody(event))
  if (!parsed.success) throw createError({ statusCode: 422, statusMessage: 'Invalid explanation request' })
  const input = parsed.data
  const result = recostProduct(input.product_id, input.as_of)
  const historical = getFinancialData().products.find((p: { product_id: string }) => String(p.product_id) === input.product_id)
  const plan = buildExplanation(result, historical?.components ?? [])
  const evidence = result.components.flatMap(c => c.applied_submissions.map((s: Record<string, unknown>) => ({ material_id: c.material_id, description: c.description, ...s })))
  const fallback = { mode: 'local', summary: renderExplanation(plan), evidence, warnings: result.warnings, baseline_verified: result.baseline_verified, prompt_version: PROMPT_VERSION }
  if (!input.use_ai) return fallback
  if (process.env.AI_ALLOW_EXTERNAL_DATA !== 'true') return { ...fallback, fallback_reason: 'External AI data sharing is disabled' }
  const apiKey = process.env.OPENAI_API_KEY
  const model = process.env.OPENAI_MODEL
  if (!apiKey || !model) return { ...fallback, fallback_reason: 'AI API key or model is not configured' }
  if (!plan.changed.length) return { ...fallback, fallback_reason: 'No changes require AI ranking' }
  const payload = JSON.stringify(plan.changed.map(({ id, historical_delta, adjustment, remarks, submissions }) => ({ id, historical_delta, adjustment, remarks, submissions })))
  // Bound UTF-8 payload conservatively; provider framing and exact token bounds still require PR-12 verification.
  if (Buffer.byteLength(payload + PROMPT, 'utf8') > MAX_EVIDENCE_BYTES) return { ...fallback, fallback_reason: 'Evidence exceeds AI request size limit' }
  const overallStarted = Date.now()
  const deadline = overallStarted + 25000
  for (let attempt=0; attempt<2; attempt++) {
    let requestId: string
    try { requestId = reserveAIRequest(user.id, model) } catch { return { ...fallback, fallback_reason: 'AI budget, request limit or pricing configuration prevented this request' } }
    const started = Date.now()
    let responseReceived = false
    try {
      const remaining = deadline-Date.now()
      if (remaining<500) throw new Error('Deadline exceeded')
      const client = new OpenAI({ apiKey, timeout: remaining, maxRetries: 0 })
      const response = await client.responses.create({ model, store: false, max_output_tokens: MAX_OUTPUT_TOKENS, instructions: PROMPT, input: payload }, { signal: AbortSignal.timeout(remaining) })
      responseReceived = true
      const actualCost = finishAIRequest(requestId, response.usage?.input_tokens ?? null, response.usage?.output_tokens ?? null, Date.now()-started, 'received')
      const usage = db.prepare('SELECT status FROM ai_usage WHERE id=?').get(requestId) as {status:string}
      if (usage.status!=='received') throw new Error('Usage unavailable or reservation exceeded')
      if (response.status !== 'completed') throw new Error('Incomplete response')
      const output = z.object({ component_ids: z.array(z.string()) }).strict().parse(JSON.parse(response.output_text))
      const summary = renderExplanation(plan, output.component_ids)
      db.prepare('UPDATE ai_usage SET status=? WHERE id=?').run('validated', requestId)
      writeAudit(user.id, 'AI_EXPLANATION', 'product', result.product_id, null, { request_id: requestId, model, prompt_version: PROMPT_VERSION, input_tokens: response.usage?.input_tokens, output_tokens: response.usage?.output_tokens, cost_usd: actualCost, duration_ms: Date.now()-started })
      return { ...fallback, summary, mode: 'ai-assisted', model, request_id: requestId, selected_evidence: evidence, token_usage: response.usage, cost_usd: actualCost, response_time_seconds: (Date.now()-overallStarted)/1000 }
    } catch (error) {
      const retry = !responseReceived && canRetryAI(error, attempt, deadline-Date.now())
      try {
        const row = db.prepare('SELECT status FROM ai_usage WHERE id=?').get(requestId) as {status:string} | undefined
        if (row?.status === 'reserved') finishAIRequest(requestId, null, null, Date.now()-started, retry ? 'rate_limited_retry' : 'failed_or_unknown')
        else if (row?.status === 'received') db.prepare('UPDATE ai_usage SET status=? WHERE id=?').run('response_validation_failed',requestId)
        writeAudit(user.id,'AI_FALLBACK','product',result.product_id,null,{request_id:requestId,model,prompt_version:PROMPT_VERSION,duration_ms:Date.now()-started},retry ? 'Provider rate limit; one bounded retry' : 'AI request or validation failed')
      } catch { /* Preserve local fallback and reservation. */ }
      if (retry) { await delay(500); continue }
      return { ...fallback, request_id: requestId, fallback_reason: 'AI request or validation failed' }
    }
  }
  return { ...fallback, fallback_reason: 'AI retry limit reached' }
})
