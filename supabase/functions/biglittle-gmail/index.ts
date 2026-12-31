import { handler } from './worker.mjs'

const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const endpoint = Deno.env.get('SUPABASE_URL') + '/rest/v1/rpc/'

async function rpc(name: string, body: object) {
  const response = await fetch(endpoint + name, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(5000),
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error('Queue RPC failed')
  return response.json()
}

Deno.serve(handler({
  workerKey: Deno.env.get('GMAIL_WORKER_KEY'),
  from: Deno.env.get('GMAIL_FROM'),
  clientId: Deno.env.get('GMAIL_CLIENT_ID'),
  clientSecret: Deno.env.get('GMAIL_CLIENT_SECRET'),
  refreshToken: Deno.env.get('GMAIL_REFRESH_TOKEN'),
}, rpc, fetch))
