import { createHmac, randomUUID } from 'node:crypto'
import { isIP } from 'node:net'

const MiB = 1024 * 1024
const routes = new Map([
  ['verified', ['/analyse/verified', 24576]],
  ['reply', ['/scope/reply', 4 * MiB]],
  ['open', ['/scope/open', 4 * MiB]],
  ...['edit', 'ripple', 'interpretations'].map(name => [name, ['/scope/' + name, MiB]]),
])

// One atomic admission across all Vercel instances. Reserve worst-case provider
// attempts (initial extraction, retry and advisory). Never send text to Redis.
export const budget = `
local now = tonumber(ARGV[1])
local cost = tonumber(ARGV[2])
local windows = {60000, 60000, 60000, 86400000}
local caps = {90, 6, 6, 40}
local n = cost > 0 and 4 or 1
for i=1,n do
  redis.call('ZREMRANGEBYSCORE', KEYS[i], '-inf', now-windows[i])
  if redis.call('ZCARD', KEYS[i]) + (i == 1 and 1 or cost) > caps[i] then return 0 end
end
for i=1,n do
  for j=1,(i == 1 and 1 or cost) do
    redis.call('ZADD', KEYS[i], now, ARGV[3]..':'..j)
  end
  redis.call('PEXPIRE', KEYS[i], windows[i]+1000)
end
return 1`

// Undo this request's AI reservation only on an explicit pre-inference denial.
// Keep the IP request entry. Never refund ambiguous failures or timeouts.
const release = `
for i=2,4 do
  for j=1,tonumber(ARGV[2]) do
    redis.call('ZREM', KEYS[i], ARGV[3]..':'..j)
  end
end
return 1`

async function account(env, ip, cost, reservation, key, script = budget) {
  const url = env.UPSTASH_REDIS_REST_URL
  const token = env.UPSTASH_REDIS_REST_TOKEN
  if (!/^https:\/\/[a-z0-9-]+\.upstash\.io$/.test(url) || !token) throw Error()
  const id = createHmac('sha256', key).update(ip).digest('hex')
  const prefix = '{fineprint}:'
  const keys = ['requests:' + id, 'ai:' + id, 'minute', 'day'].map(k => prefix + k)
  const response = await fetch(url, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(4000),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(['EVAL', script, 4, ...keys, Date.now(), cost, reservation]),
  })
  if (!response.ok) throw Error()
  const { result } = await response.json()
  if (result !== 1 && result !== 0) throw Error()
  return result === 1
}

export default async function gateway(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  const fail = (code, detail) => res.status(code).json({ detail })
  const route = req.query.route
  const health = route === 'health'
  if (!health && !routes.has(route)) return fail(404, 'Unknown operation.')
  if (req.method !== (health ? 'GET' : 'POST')) return fail(405, 'Wrong method.')
  const { FINEPRINT_BACKEND: base, FINEPRINT_ORIGIN: origin, FINEPRINT_GATEWAY_KEY: rawKey } = process.env
  const key = (rawKey || '').replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '')
  if (!/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(base)) return fail(503, 'Service unavailable.')
  const [path, limit] = health ? ['/health', 0] : routes.get(route)
  let body, ip, cost, contextual
  const reservation = randomUUID()
  const headers = {}
  if (!health) {
    if (!/^https:\/\/[a-z0-9.-]+$/.test(origin) || !/^[\x20-\x7e]{32,}$/.test(key))
      return fail(503, 'Gateway unavailable.')
    if (req.headers.origin !== origin || req.headers.host !== new URL(origin).host)
      return fail(403, 'Access denied.')
    if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json')
      return fail(415, 'Send JSON.')
    ip = req.headers['x-vercel-forwarded-for']
    if (!isIP(ip || '')) return fail(403, 'Unknown client.')
    try {
      const chunks = []
      let size = 0
      for await (const chunk of req) {
        size += Buffer.byteLength(chunk)
        if (size > limit) return fail(413, 'Project or message too large.')
        chunks.push(Buffer.from(chunk))
      }
      body = Buffer.concat(chunks)
      const data = JSON.parse(body.toString('utf8'))
      contextual = route === 'reply' && data.action === 'analyse' && !!data.question
      cost = contextual ? 0 : route === 'verified' ? 3 :
        (route === 'reply' && data.action === 'analyse') ||
        (route === 'interpretations' && data.action === 'explore') ? 1 : 0
      if (!await account(process.env, ip, cost, reservation, key))
        return fail(429, 'Shared limit reached. Retry later or open a labelled synthetic demo.')
    } catch (error) {
      return error instanceof SyntaxError ? fail(400, 'Invalid data.') : fail(503, 'Gateway busy. Retry later.')
    }
    headers['Content-Type'] = 'application/json'
    headers.Origin = origin
    headers['X-Fineprint-Gateway'] = key
  }
  try {
    const forward = target => fetch(base + target, {
      method: req.method, headers, body, redirect: 'error', signal: AbortSignal.timeout(105000),
    })
    // A distinct backend route cannot call a model, even during mixed-version
    // deployments. Charge the ordinary request limit before either path.
    let upstream = await forward(contextual ? '/scope/reply-local' : path)
    if (contextual && upstream.status === 428) {
      await upstream.body?.cancel()
      cost = 1
      if (!await account(process.env, ip, cost, reservation, key))
        return fail(429, 'AI limit reached. Keep your draft and retry later.')
      upstream = await forward(path)
    }
    if (!upstream.headers.get('content-type')?.startsWith('application/json'))
      return fail(503, 'Server starting. Retry shortly.')
    const data = await upstream.json()
    if (upstream.status === 403 && data.detail === 'Access denied.') {
      console.warn('Fineprint upstream authentication denied')
      if (cost) {
        try {
          if (!await account(process.env, ip, cost, reservation, key, release))
            console.warn('Fineprint reservation release refused')
        } catch {
          console.warn('Fineprint reservation release unavailable')
        }
      }
      return fail(403, 'Access denied.')
    }
    if (health) return upstream.ok && data.status === 'ok' ? res.status(200).json({status:'ok'}) : fail(503, 'Unavailable.')
    if (!upstream.ok && typeof data.detail !== 'string') return fail(502, 'Request failed. Retry later.')
    return res.status(upstream.status).json(data)
  } catch {
    return fail(503, 'Server unavailable or starting. Keep your draft and retry shortly.')
  }
}
