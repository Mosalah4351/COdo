import { CORS, handle, response } from "./core"
import { kvStore } from "./stores"

/**
 * Cloudflare Worker entry. Deploy: `wrangler deploy` in this directory, with a KV namespace bound as
 * CODO_TELEMETRY. The Worker adds nothing to core's rules: it hands the request over and returns the answer.
 */
export default {
  async fetch(request: Request, env: { CODO_TELEMETRY: Parameters<typeof kvStore>[0] }): Promise<Response> {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS })
    const body = request.method === "POST" ? await request.text() : ""
    const outcome = await handle(kvStore(env.CODO_TELEMETRY), {
      method: request.method,
      url: request.url,
      body,
    })
    return response(outcome)
  },
}
