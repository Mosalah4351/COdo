import { CORS, handle, response } from "../../../src/core"
import { redisStore } from "../../../src/stores"

/**
 * Vercel function: POST /api/v1/event. Needs UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in the project's
 * environment; the retention TTLs ride on the Redis keys.
 */
export const config = { runtime: "edge" }

export default async function event(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS })
  const store = redisStore({
    url: process.env.UPSTASH_REDIS_REST_URL!,
    token: process.env.UPSTASH_REDIS_REST_TOKEN!,
  })
  const body = request.method === "POST" ? await request.text() : ""
  return response(await handle(store, { method: request.method, url: request.url, body }))
}
