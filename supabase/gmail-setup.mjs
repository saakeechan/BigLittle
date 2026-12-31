// Run only on the sender's machine during setup. Never run in an Edge Function.
import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { scope, tokenEndpoint } from './functions/biglittle-gmail/worker.mjs'

export const callback = 'http://127.0.0.1:53682/oauth2callback'

export function authorization(clientId, state, verifier) {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callback,
    response_type: 'code',
    scope,
    access_type: 'offline',
    prompt: 'consent',
    state,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  })
  return url.href
}

export function callbackCode(target, state) {
  const url = new URL(target, callback)
  if (url.origin + url.pathname !== callback || url.searchParams.get('state') !== state) return null
  return url.searchParams.get('code')
}

export async function exchange(client, code, verifier, request) {
  const response = await request(tokenEndpoint, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({
      client_id: client.client_id,
      client_secret: client.client_secret,
      redirect_uri: callback,
      grant_type: 'authorization_code',
      code_verifier: verifier,
      code,
    }),
  })
  if (!response.ok) throw new Error('Authorization failed')
  const token = await response.json()
  if (token.scope !== scope || !token.refresh_token) throw new Error('Expected offline send-only access')
  return token.refresh_token
}

async function setup(input, output) {
  if (!input || !output) throw new Error('Missing paths')
  const client = JSON.parse(await readFile(input, 'utf8')).installed
  if (!client?.client_id || !client.client_secret) throw new Error('Expected Desktop app JSON')
  const state = randomBytes(32).toString('base64url')
  const verifier = randomBytes(32).toString('base64url')
  const address = new URL(callback)
  const server = createServer()
  const code = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      server.close()
      reject(new Error('Authorization timed out'))
    }, 300000)
    server.once('error', error => {
      clearTimeout(timeout)
      reject(error)
    })
    server.on('request', (request, response) => {
      let value
      if (request.method === 'GET' && request.headers.host === address.host) {
        try { value = callbackCode(request.url, state) } catch { /* Invalid callback */ }
      }
      response.setHeader('Cache-Control', 'no-store')
      response.setHeader('Referrer-Policy', 'no-referrer')
      if (!value) {
        response.writeHead(400).end('Invalid callback')
        return
      }
      clearTimeout(timeout)
      server.close()
      response.writeHead(200, { 'Content-Type': 'text/plain' }).end('Return to the terminal to check setup.')
      resolve(value)
    })
    server.listen(Number(address.port), address.hostname, () => {
      console.log('Open this URL in your browser and choose the intended Gmail account:')
      console.log(authorization(client.client_id, state, verifier))
    })
  })
  const refreshToken = await exchange(client, code, verifier, fetch)
  const secrets = [
    'GMAIL_CLIENT_ID=' + client.client_id,
    'GMAIL_CLIENT_SECRET=' + client.client_secret,
    'GMAIL_REFRESH_TOKEN=' + refreshToken,
  ]
  await writeFile(output, secrets.join('\n') + '\n', { flag: 'wx', mode: 0o600 })
  console.log('Saved the three OAuth secrets. Import them into Edge Function secrets and delete the local file.')
}

if (globalThis.process?.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  setup(process.argv[2], process.argv[3]).catch(() => {
    console.error('Setup failed. Check the Desktop client JSON, callback port, consent and unused output path.')
    process.exitCode = 1
  })
}
