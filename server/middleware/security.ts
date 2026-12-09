import { randomUUID } from 'node:crypto'

const limits = new Map<string, { count: number; expires: number }>()
const maxBodyBytes = 65536

export default defineEventHandler((event) => {
  const requestId = randomUUID()
  const path = getRequestURL(event).pathname
  const method = getMethod(event)
  const started = Date.now()
  setResponseHeaders(event, {
    'X-Request-ID': requestId,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
  })
  if (process.env.NODE_ENV === 'production') {
    setResponseHeader(event, 'Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'")
  }
  if (!path.startsWith('/api/')) return
  setResponseHeader(event, 'Cache-Control', 'no-store')
  // Never log arbitrary URL segments, query strings, headers or bodies.
  const known = /^\/api\/(health|auth\/(login|logout|me)|workspace(?:\/(import|export))?|procurement\/(products|recost|explain)|setup(?:\/admin)?|setup-status)$/.test(path)
  event.node.res.once('finish', () => console.log(JSON.stringify({ timestamp: new Date().toISOString(), request_id: requestId, method, path: known ? path : '/api/[other]', status: event.node.res.statusCode, duration_ms: Date.now()-started })))
  const ip = event.node.req.socket.remoteAddress || 'unknown'
  const now = Date.now()
  for (const [key, entry] of limits) if (entry.expires <= now) limits.delete(key)
  const login = path === '/api/auth/login'
  const key = `${ip}:${login ? 'login' : 'api'}`
  const maximum = login ? 10 : 120
  let entry = limits.get(key)
  if (!entry) {
    entry = { count: 0, expires: now + 60000 }
    limits.set(key, entry)
  }
  if (++entry.count > maximum) {
    setResponseHeader(event, 'Retry-After', Math.max(1, Math.ceil((entry.expires-now)/1000)))
    throw createError({ statusCode: 429, statusMessage: 'Too many requests' })
  }
  if (['POST','PUT','PATCH','DELETE'].includes(method)) {
    const origin = getHeader(event,'origin')
    const expected = process.env.APP_ORIGIN || 'http://127.0.0.1:3001'
    if ((origin && origin !== expected) || getHeader(event,'sec-fetch-site') === 'cross-site') throw createError({ statusCode: 403, statusMessage: 'Invalid request origin' })
    // This JSON-only API does not accept streaming or compressed request bodies.
    // Reject these BEFORE parsing, so a missing Content-Length cannot bypass the limit.
    if (getHeader(event,'transfer-encoding')) throw createError({ statusCode: 411, statusMessage: 'Content-Length required' })
    const encoding = getHeader(event,'content-encoding')
    if (encoding && encoding.toLowerCase() !== 'identity') throw createError({ statusCode: 415, statusMessage: 'Compressed request bodies not supported' })
    const lengthHeader = getHeader(event,'content-length')
    if (lengthHeader && !/^\d+$/.test(lengthHeader)) throw createError({ statusCode: 400, statusMessage: 'Invalid Content-Length' })
    const length = Number(lengthHeader || 0)
    if (!Number.isSafeInteger(length) || length > maxBodyBytes) throw createError({ statusCode: 413, statusMessage: 'Request too large' })
    if (length > 0 && !/^application\/json(?:\s*;|$)/i.test(getHeader(event,'content-type') || '')) throw createError({ statusCode: 415, statusMessage: 'JSON request required' })
  }
})
