// Retry only an explicit rate-limit rejection. Ambiguous failures may already be billed.
export function canRetryAI(error: unknown, attempt: number, remainingMs: number) {
  return attempt===0 && remainingMs>=1500 && typeof error==='object' && error!==null && 'status' in error && error.status===429
}
