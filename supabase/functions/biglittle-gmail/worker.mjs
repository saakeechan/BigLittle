export const scope = 'https://www.googleapis.com/auth/gmail.send'
export const tokenEndpoint = 'https://oauth2.googleapis.com/token'

function encode(text) {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function message(from, recipient, body) {
  // A single mailbox only. Never interpret user data as extra MIME headers.
  const mailbox = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9.-]+$/
  if (!mailbox.test(recipient) || recipient.trim() !== recipient || /[\r\n]/.test(recipient)) return null
  const mime = [
    'From: BigLittle <' + from + '>',
    'To: ' + recipient,
    body.startsWith('Meeting scheduled') ? 'Subject: BigLittle meeting scheduled' : 'Subject: BigLittle interview scheduled',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    encode(body).match(/.{1,76}/g).join('\r\n'),
  ].join('\r\n')
  return encode(mime).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

async function accessToken(config, request) {
  const response = await request(tokenEndpoint, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
      grant_type: 'refresh_token',
    }),
  })
  if (!response.ok) throw new Error('Token refresh failed')
  const token = await response.json()
  if (!token.access_token || (token.scope && token.scope !== scope)) throw new Error('Invalid token')
  return token.access_token
}

export async function deliver(config, rpc, request) {
  if (!/^[a-z0-9.]+@gmail\.com$/i.test(config.from) || config.from.trim() !== config.from ||
      !config.clientId || !config.clientSecret || !config.refreshToken) {
    throw new Error('Invalid Gmail configuration')
  }
  // Authentication failures before a claim leave every row eligible.
  const token = await accessToken(config, request)
  const deadline = Date.now() + 35000
  for (let count = 0; count < 20 && Date.now() < deadline; count++) {
    const mail = await rpc('biglittle_gmail_claim', {})
    if (!mail) return
    const raw = message(config.from, mail.recipient, mail.body)
    let status = 400
    let id = null
    if (raw) {
      // A timeout, lost response, 5xx, or malformed success leaves the claim
      // intact. Gmail has no idempotency key for messages.send.
      const response = await request('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw }),
      })
      status = response.status
      if (status === 200) {
        id = (await response.json()).id
        if (typeof id !== 'string' || !id.trim()) throw new Error('Missing Gmail message ID')
      } else if (status < 400 || status >= 500 || status === 408) {
        throw new Error('Uncertain Gmail response')
      }
    }
    const saved = await rpc('biglittle_gmail_finish', {
      ticket: mail.claim, status_code: status, message_id: id,
    })
    if (!saved) throw new Error('Could not record outcome')
    if (status === 401 || status === 429) return
  }
}

export function handler(config, rpc, request) {
  return async incoming => {
    if (incoming.method !== 'POST') return new Response(null, { status: 405 })
    const supplied = incoming.headers.get('X-Worker-Key')
    const key = config.workerKey
    if (!key || key.length < 32 || !supplied || supplied.length !== key.length) {
      return new Response(null, { status: 403 })
    }
    let difference = 0
    for (let i = 0; i < key.length; i++) difference |= key.charCodeAt(i) ^ supplied.charCodeAt(i)
    if (difference) return new Response(null, { status: 403 })
    try {
      await deliver(config, rpc, request)
      return new Response(null, { status: 204 })
    } catch {
      // Never log credentials, recipient addresses or interview details.
      return new Response(null, { status: 503 })
    }
  }
}
