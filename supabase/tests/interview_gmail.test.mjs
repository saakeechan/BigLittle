import { test as register } from 'node:test'
import assert from 'node:assert/strict'
import { authorization, callback, callbackCode, exchange } from '../gmail-setup.mjs'
import { handler, scope, tokenEndpoint } from '../functions/biglittle-gmail/worker.mjs'

// Also expose results to embedded Node runtimes without a TAP reporter.
export const results = []
function test(name, check) {
  register(name, async () => {
    try {
      await check()
      results.push({ name, passed: true })
    } catch (error) {
      results.push({ name, passed: false, error: error.message })
      throw error
    }
  })
}

const config = {
  workerKey: 'x'.repeat(32), from: 'sender@gmail.com',
  clientId: 'test', clientSecret: 'secret', refreshToken: 'refresh',
}
const body = 'Interview — 10:00 UTC\nLocation: Café 東京\nBcc: text only'

function fixture(send, options = {}) {
  const rows = ['applicant', 'poster'].map(claim => ({
    claim, recipient: claim + '@example.org', body,
  }))
  const sent = []
  async function rpc(name, args) {
    if (name === 'biglittle_gmail_claim') {
      const row = rows.find(row => !row.claimed)
      if (row) row.claimed = true
      return row
    }
    assert.equal(name, 'biglittle_gmail_finish')
    if (options.loseWrite) throw Error('database unavailable')
    rows.find(row => row.claim === args.ticket).result = args
    return true
  }
  async function request(url, init) {
    if (url === tokenEndpoint) {
      assert.equal(init.body.get('grant_type'), 'refresh_token')
      assert.equal(init.body.get('refresh_token'), config.refreshToken)
      if (options.noToken) return new Response(null, { status: 400 })
      return Response.json({ access_token: 'fake', scope })
    }
    assert.equal(url, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send')
    assert.equal(init.headers.Authorization, 'Bearer fake')
    const { raw } = JSON.parse(init.body)
    assert.match(raw, /^[a-zA-Z0-9_-]+$/)
    sent.push(Buffer.from(raw, 'base64url').toString())
    return send(sent.length)
  }
  const run = handler(config, rpc, request)
  return {
    rows, sent,
    invoke: (key = config.workerKey) => run(new Request('https://example.org', {
      method: 'POST', headers: { 'X-Worker-Key': key },
    })),
  }
}

test('offline consent requests only gmail.send and binds the code to the callback and PKCE', async () => {
  const url = new URL(authorization('client', 'state', 'verifier'))
  assert.equal(url.searchParams.get('scope'), 'https://www.googleapis.com/auth/gmail.send')
  assert.equal(url.searchParams.get('access_type'), 'offline')
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(url.searchParams.get('redirect_uri'), 'http://127.0.0.1:53682/oauth2callback')
  const target = callback + '?state=state&code=test'
  assert.equal(callbackCode(target, 'state'), 'test')
  assert.equal(callbackCode(target, 'wrong'), null)
  assert.equal(callbackCode('/other?state=state&code=test', 'state'), null)
  const client = { client_id: 'client', client_secret: 'fake' }
  const token = await exchange(client, 'test', 'verifier', async (url, init) => {
    assert.equal(url, tokenEndpoint)
    assert.equal(init.body.get('code_verifier'), 'verifier')
    assert.equal(init.body.get('redirect_uri'), callback)
    return Response.json({ scope, refresh_token: 'fake' })
  })
  assert.equal(token, 'fake')
  for (const result of [{ scope }, { scope: scope + ' extra', refresh_token: 'fake' }]) {
    await assert.rejects(exchange(client, 'test', 'verifier', async () => Response.json(result)))
  }
})

test('one UTF-8 message per recipient, including with concurrent triggers', async () => {
  const f = fixture(n => Response.json({ id: 'mail-' + n }))
  await Promise.all([f.invoke(), f.invoke()])
  assert.equal(f.sent.length, 2)
  for (const [i, mime] of f.sent.entries()) {
    const [headers, encoded] = mime.split('\r\n\r\n')
    assert.match(headers, /From: BigLittle <sender@gmail.com>/)
    assert.deepEqual(headers.match(/^To: .*$/gm), ['To: ' + f.rows[i].recipient])
    assert.doesNotMatch(headers, /cc:/i)
    assert.equal(Buffer.from(encoded, 'base64').toString(), body)
    assert.equal(f.rows[i].result.message_id, 'mail-' + (i + 1))
  }
})

test('unauthorized calls and failed token refresh cannot claim mail', async () => {
  const f = fixture(assert.fail, { noToken: true })
  assert.equal((await f.invoke('y'.repeat(32))).status, 403)
  assert.equal((await f.invoke()).status, 503)
  assert.ok(f.rows.every(row => !row.claimed))
})

test('header injection is rejected locally and the other recipient still gets mail', async () => {
  const f = fixture(() => Response.json({ id: 'ok' }))
  f.rows[0].recipient += '\r\nBcc: extra@example.org'
  await f.invoke()
  assert.equal(f.rows[0].result.status_code, 400)
  assert.equal(f.sent.length, 1)
  assert.match(f.sent[0], /To: poster@example.org/)
})

for (const status of [401, 429, 403, 400]) {
  test('record definite rejection ' + status, async () => {
    const f = fixture(() => new Response(null, { status }))
    await f.invoke()
    assert.equal(f.rows[0].result.status_code, status)
    assert.equal(f.rows[0].result.message_id, null)
    assert.equal(f.sent.length, [401, 429].includes(status) ? 1 : 2)
  })
}

for (const [reason, response] of [
  ['timeout', () => { throw Error('timeout') }],
  ['HTTP 408', () => new Response(null, { status: 408 })],
  ['HTTP 503', () => new Response(null, { status: 503 })],
  ['missing ID', () => Response.json({})],
  ['unreadable response', () => new Response('invalid')],
  ['lost database write', () => Response.json({ id: 'ok' })],
]) {
  test('never automatically resend an uncertain message after ' + reason, async () => {
    const options = { loseWrite: reason === 'lost database write' }
    const f = fixture(n => n === 1 ? response() : Response.json({ id: 'ok' }), options)
    assert.equal((await f.invoke()).status, 503)
    assert.equal(f.rows[0].result, undefined)
    options.loseWrite = false
    assert.equal((await f.invoke()).status, 204)
    assert.equal(f.sent.length, 2)
    assert.match(f.sent[1], /To: poster@example.org/)
    assert.equal(f.rows[1].result.message_id, 'ok')
  })
}
