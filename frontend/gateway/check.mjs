import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import gateway from '../api/gateway.mjs'

const origin = 'https://example.vercel.app'
const backend = 'https://example.onrender.com'
const key = 'x'.repeat(48)
Object.assign(process.env, {
  FINEPRINT_BACKEND: backend, FINEPRINT_ORIGIN: origin, FINEPRINT_GATEWAY_KEY: key,
  UPSTASH_REDIS_REST_URL: 'https://example.upstash.io', UPSTASH_REDIS_REST_TOKEN: 'fake',
})
async function send(route, text = '{}', headers = {}) {
  const req = Object.assign(Readable.from([Buffer.from(text)]), {
    query: { route }, method: route === 'health' ? 'GET' : 'POST',
    headers: { origin, host: 'example.vercel.app', 'content-type': 'application/json',
      'x-vercel-forwarded-for': '192.0.2.7', 'x-fineprint-gateway': 'untrusted', ...headers },
  })
  return gateway(req, {
    setHeader(_, value) { assert.equal(value, 'no-store') },
    status(code) { this.code = code; return this },
    json(data) { return [this.code, data] },
  })
}
test('only approved routes, origins, sizes and media types reach quota checks', async t => {
  const call = t.mock.method(globalThis, 'fetch', () => { throw Error() })
  assert.equal((await send('unknown'))[0], 404)
  assert.equal((await send('verified', '{}', {origin:'null'}))[0], 403)
  assert.equal((await send('verified', '{}', {'content-type':'text/plain'}))[0], 415)
  assert.equal((await send('verified', 'x'.repeat(24577)))[0], 413)
  assert.equal((await send('verified', '{'))[0], 400)
  assert.equal(call.mock.callCount(), 0)
})
test('health uses no secret or project data', async t => {
  t.mock.method(globalThis, 'fetch', async (url, args) => {
    assert.equal(url, backend + '/health')
    assert.deepEqual(args.headers, {})
    return Response.json({status:'ok'})
  })
  assert.deepEqual(await send('health'), [200, {status:'ok'}])
})
test('server-only credentials, fixed routes and conservative reservations', async t => {
  const call = t.mock.method(globalThis, 'fetch', async () => Response.json({result:1}))
  for (const [route, action, cost] of [['verified','',3], ['interpretations','explore',1],
    ['reply','analyse',1], ['reply','approve',0], ['open','',0]]) {
    const text = JSON.stringify({action, text:'synthetic words'})
    assert.equal((await send(route,text))[0], 200)
    const [redis, upstream] = call.mock.calls.slice(-2).map(c => c.arguments)
    assert.equal(JSON.parse(redis[1].body).at(-2), cost)
    assert.ok(!redis[1].body.includes('synthetic words') && !redis[1].body.includes('192.0.2.7'))
    assert.equal(upstream[0], backend + (route === 'verified' ? '/analyse/verified' : '/scope/'+route))
    assert.equal(upstream[1].headers['X-Fineprint-Gateway'], key)
    assert.equal(upstream[1].body.toString(), text)
    assert.equal(upstream[1].redirect, 'error')
  }
})
test('shared budget denies before forwarding and fails closed on outage', async t => {
  const call = t.mock.method(globalThis, 'fetch', async () => Response.json({result:0}))
  assert.equal((await send('verified'))[0], 429)
  call.mock.mockImplementation(async () => { throw Error('secret') })
  const error = await send('verified')
  assert.equal(error[0], 503)
  assert.ok(!JSON.stringify(error).includes('secret'))
  assert.equal(call.mock.callCount(), 2)
})
test('cold start and upstream errors preserve safe retry guidance', async t => {
  const call = t.mock.method(globalThis, 'fetch', async () => Response.json({result:1}))
  call.mock.mockImplementationOnce(async () => new Response('private upstream error',{status:503}),1)
  assert.equal((await send('open'))[0], 503)
})
test('backend authentication denial releases only the matching AI reservation', async t => {
  const call = t.mock.method(globalThis, 'fetch', async url => url.startsWith(backend)
    ? Response.json({detail:'Access denied.'}, {status:403}) : Response.json({result:1}))
  assert.equal((await send('verified'))[0],403)
  assert.equal(call.mock.callCount(),3)
  const [reserve,forward,refund] = call.mock.calls.map(c=>JSON.parse(c.arguments[1].body))
  assert.deepEqual(forward,{})
  assert.deepEqual(refund.slice(2,7),reserve.slice(2,7))
  assert.deepEqual(refund.slice(-2),reserve.slice(-2))
  assert.match(refund[1],/for i=2,4/)
  assert.match(refund[1],/ZREM'/)
  assert.equal((await send('open'))[0],403)
  assert.equal(call.mock.callCount(),5)
})
test('ambiguous upstream errors retain AI reservations',async t=>{
  const call=t.mock.method(globalThis,'fetch',async url=>url.startsWith(backend)
    ? Response.json({detail:'Unavailable'}, {status:503}):Response.json({result:1}))
  assert.equal((await send('verified'))[0],503)
  assert.equal(call.mock.callCount(),2)
})
test('configuration padding is removed before signing and checking length',async t=>{
  const call=t.mock.method(globalThis,'fetch',async ()=>Response.json({result:1}))
  try {
    process.env.FINEPRINT_GATEWAY_KEY=' '+key+'\r\n'
    assert.equal((await send('verified'))[0],200)
    assert.equal(call.mock.calls[1].arguments[1].headers['X-Fineprint-Gateway'],key)
    process.env.FINEPRINT_GATEWAY_KEY='x'.repeat(31)+'\n'
    assert.equal((await send('verified'))[0],503)
    assert.equal(call.mock.callCount(),2)
  } finally {
    process.env.FINEPRINT_GATEWAY_KEY=key
  }
})
