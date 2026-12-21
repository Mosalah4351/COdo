import type { Store } from "./core"

/** In-memory storage: the local collector, the tests, and nothing else. Lives as long as the process. */
export function memoryStore(): Store & { entries: Map<string, { value: string; ttl: number }> } {
  const entries = new Map<string, { value: string; ttl: number }>()
  return {
    entries,
    async put(key, value, ttl) {
      entries.set(key, { value, ttl })
    },
    async list(prefix) {
      return [...entries.keys()].filter((key) => key.startsWith(prefix))
    },
    async remove(key) {
      entries.delete(key)
    },
    async count(prefix) {
      return [...entries.keys()].filter((key) => key.startsWith(prefix)).length
    },
  }
}

type KVNamespace = {
  put(key: string, value: string, options: { expirationTtl: number }): Promise<void>
  list(options: { prefix: string; cursor?: string }): Promise<{ keys: { name: string }[]; cursor?: string; list_complete: boolean }>
  delete(key: string): Promise<void>
}

/** Cloudflare KV. The TTL is the retention policy: KV drops the row itself when it expires. */
export function kvStore(namespace: KVNamespace): Store {
  return {
    async put(key, value, ttl) {
      await namespace.put(key, value, { expirationTtl: ttl })
    },
    async list(prefix) {
      const names: string[] = []
      let cursor: string | undefined
      for (;;) {
        const page = await namespace.list({ prefix, cursor })
        names.push(...page.keys.map((key) => key.name))
        if (page.list_complete || !page.cursor) return names
        cursor = page.cursor
      }
    },
    async remove(key) {
      await namespace.delete(key)
    },
    async count(prefix) {
      return (await this.list(prefix)).length
    },
  }
}

type Upstash = { url: string; token: string }

async function command(upstash: Upstash, ...args: string[]): Promise<unknown> {
  const response = await fetch(upstash.url, {
    method: "POST",
    headers: { authorization: `Bearer ${upstash.token}`, "content-type": "application/json" },
    body: JSON.stringify(args),
  })
  if (!response.ok) throw new Error(`redis ${response.status}`)
  return ((await response.json()) as { result?: unknown }).result
}

/** Upstash Redis, for the Vercel function. EX carries the same retention the KV adapter gets from expirationTtl. */
export function redisStore(upstash: Upstash): Store {
  return {
    async put(key, value, ttl) {
      await command(upstash, "SET", key, value, "EX", String(ttl))
    },
    async list(prefix) {
      const names: string[] = []
      let cursor = "0"
      for (;;) {
        const page = (await command(upstash, "SCAN", cursor, "MATCH", `${prefix}*`, "COUNT", "500")) as [
          string,
          string[],
        ]
        names.push(...page[1])
        cursor = page[0]
        if (cursor === "0") return names
      }
    },
    async remove(key) {
      await command(upstash, "DEL", key)
    },
    async count(prefix) {
      return (await this.list(prefix)).length
    },
  }
}
