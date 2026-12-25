import { CORS, handle, response } from "../../../../src/core"
import { redisStore } from "../../../../src/stores"

/** Vercel function: DELETE /api/v1/install/<id> deletes that install ID and every event under it. */
export const config = { runtime: "edge" }

export default async function install(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS })
  const store = redisStore({
    url: process.env.UPSTASH_REDIS_REST_URL!,
    token: process.env.UPSTASH_REDIS_REST_TOKEN!,
  })
  return response(await handle(store, { method: request.method, url: request.url, body: "" }))
}
