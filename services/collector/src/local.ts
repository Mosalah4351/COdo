import { CORS, handle, response } from "./core"
import { memoryStore } from "./stores"

/**
 * The collector on this machine: `bun run src/local.ts`, then point COdo at it with
 * CODO_TELEMETRY_ENDPOINT=http://127.0.0.1:8791/v1/event.
 *
 * It is the same core the Worker and the Vercel function run, over a Map, so what passes here is what passes there.
 * Nothing is kept after the process exits.
 */
const store = memoryStore()

const server = Bun.serve({
  port: Number(process.env.PORT ?? 8791),
  idleTimeout: 0,
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS })
    const body = request.method === "POST" ? await request.text() : ""
    const outcome = await handle(store, { method: request.method, url: request.url, body })
    console.error(`${outcome.kind} ${request.method} ${new URL(request.url).pathname}`)
    return response(outcome)
  },
})

console.error(`collector on http://127.0.0.1:${server.port}/v1/event`)
