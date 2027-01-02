// Only the private queue can issue a ticket. Each profile revision invalidates the previous one.
const model = new Supabase.ai.Session('gte-small')
const endpoint = Deno.env.get('SUPABASE_URL') + '/rest/v1/rpc/'
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

async function rpc(name: string, body: object) {
  const response = await fetch(endpoint + name, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(name + ' failed with ' + response.status)
  return response.json()
}

async function embed(text: string) {
  if (!text) return null
  const vector = await model.run(text, { mean_pool: true, normalize: true })
  if (vector.length !== 384) throw new Error('Unexpected embedding size')
  return JSON.stringify(Array.from(vector))
}

Deno.serve(async request => {
  if (request.method !== 'POST') return new Response(null, { status: 405 })
  const ticket = (await request.json().catch(() => null))?.ticket
  if (typeof ticket !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(ticket)) {
    return new Response(null, { status: 401 })
  }
  try {
    const input = await rpc('biglittle_embedding_input', { ticket })
    if (!input) return new Response(null, { status: 403 })
    const stored = await rpc('biglittle_embedding_save', {
      ticket,
      focus_vector: await embed(input.focus),
      need_vector: null, // Preserve the existing RPC signature for queued jobs.
      skills_vector: await embed(input.skills),
    })
    return Response.json({ stored })
  } catch (error) {
    console.error('Embedding job failed', error instanceof Error ? error.name : 'unknown')
    return new Response(null, { status: 503 })
  }
})
