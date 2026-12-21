import { describe, expect, test } from "bun:test"
import { EVENT_RETENTION_DAYS, INSTALL_RETENTION_DAYS, SECONDS_PER_DAY, forget, handle, record, validate } from "../src/core"
import { memoryStore } from "../src/stores"

const install = "3f0c2b1e-9a44-4f77-9d20-2c9c8b7f1a55"

const heartbeat = (extra: Record<string, unknown> = {}) => ({
  v: 1,
  event: "heartbeat",
  install,
  version: "3.1.9",
  channel: "local",
  os: "linux",
  arch: "x64",
  at: "2026-12-21T17:00:00.000Z",
  ...extra,
})

const feedback = (extra: Record<string, unknown> = {}) => ({ ...heartbeat(), event: "feedback", rating: 4, ...extra })

describe("what the collector accepts", () => {
  test("a heartbeat and a feedback row are accepted as they arrive", () => {
    const one = validate(heartbeat())
    expect(one.ok).toBe(true)
    const two = validate(feedback({ text: "the judge is quick now" }))
    expect(two.ok).toBe(true)
  })

  test("an extra field is refused by name, never dropped quietly", () => {
    const result = validate(heartbeat({ prompt: "my secret plan" }))
    expect(result).toEqual({ ok: false, status: 400, error: "unexpected field: prompt" })
  })

  test("a nested object cannot ride inside a known field", () => {
    const result = validate(heartbeat({ agent: { name: "build" } }))
    expect(result).toEqual({ ok: false, status: 400, error: "agent must be a string" })
  })

  test("a heartbeat cannot carry feedback fields", () => {
    expect(validate(heartbeat({ text: "hi" }))).toEqual({ ok: false, status: 400, error: "unexpected field: text" })
    expect(validate(heartbeat({ rating: 5 }))).toEqual({ ok: false, status: 400, error: "unexpected field: rating" })
  })

  test("feedback needs a whole rating from 1 to 5", () => {
    expect(validate(feedback({ rating: 0 })).ok).toBe(false)
    expect(validate(feedback({ rating: 6 })).ok).toBe(false)
    expect(validate(feedback({ rating: 3.5 })).ok).toBe(false)
    expect(validate(feedback({ rating: "4" })).ok).toBe(false)
  })

  test("the free text is capped", () => {
    expect(validate(feedback({ text: "x".repeat(2001) })).ok).toBe(false)
    expect(validate(feedback({ text: "x".repeat(2000) })).ok).toBe(true)
  })

  test("control characters and empty required fields are refused", () => {
    expect(validate(heartbeat({ version: "3.1.9\u0000" })).ok).toBe(false)
    expect(validate(heartbeat({ version: "   " })).ok).toBe(false)
    expect(validate(heartbeat({ install: "not an id" })).ok).toBe(false)
    expect(validate(heartbeat({ at: "yesterday" })).ok).toBe(false)
  })

  test("an unknown event name is refused", () => {
    expect(validate({ ...heartbeat(), event: "crash" }).ok).toBe(false)
    expect(validate([]).ok).toBe(false)
    expect(validate(null).ok).toBe(false)
  })
})

describe("one request, start to finish", () => {
  const call = (body: string, method = "POST") =>
    handle(memoryStore(), { method, url: "https://collector.test/v1/event", body })

  test("a valid heartbeat is stored and answered 202", async () => {
    const store = memoryStore()
    const outcome = await handle(store, {
      method: "POST",
      url: "https://collector.test/v1/event",
      body: JSON.stringify(heartbeat()),
    })
    expect(outcome).toEqual({ kind: "accepted", status: 202 })
    expect(await store.count(`ev:${install}:`)).toBe(1)
  })

  test("an oversized body is refused before it is parsed", async () => {
    const outcome = await call(JSON.stringify(heartbeat({ model: "m".repeat(5000) })))
    expect(outcome).toEqual({ kind: "rejected", status: 413, error: "body is larger than 4096 bytes" })
  })

  test("a body that is not JSON is refused", async () => {
    expect(await call("{oops")).toEqual({ kind: "rejected", status: 400, error: "body must be JSON" })
  })

  test("only POST and DELETE are served", async () => {
    expect((await call("", "GET")).kind).toBe("rejected")
  })
})

describe("retention and deletion", () => {
  test("every row carries its lifetime when it is written", async () => {
    const store = memoryStore()
    await record(store, (validate(heartbeat()) as any).event)
    const event = [...store.entries.entries()].find(([key]) => key.startsWith("ev:"))!
    const installRow = [...store.entries.entries()].find(([key]) => key.startsWith("install:"))!
    expect(event[1].ttl).toBe(EVENT_RETENTION_DAYS * SECONDS_PER_DAY)
    expect(installRow[1].ttl).toBe(INSTALL_RETENTION_DAYS * SECONDS_PER_DAY)
  })

  test("each event pushes the install's own clock out", async () => {
    const store = memoryStore()
    const first = validate(heartbeat({ at: "2026-12-01T00:00:00.000Z" }))
    const second = validate(heartbeat({ at: "2026-12-20T00:00:00.000Z" }))
    await record(store, (first as any).event)
    await record(store, (second as any).event)
    expect(store.entries.get(`install:${install}`)!.value).toBe("2026-12-20T00:00:00.000Z")
  })

  test("deleting an install removes its events and leaves other installs alone", async () => {
    const store = memoryStore()
    await record(store, (validate(heartbeat()) as any).event)
    await record(store, (validate(heartbeat()) as any).event)
    const other = "8a7f6e5d-4c3b-2a19-8f7e-6d5c4b3a2f10"
    await record(store, (validate(heartbeat({ install: other })) as any).event)

    expect(await forget(store, install)).toEqual({ removed: 2 })
    expect(await store.count(`ev:${install}:`)).toBe(0)
    expect(store.entries.has(`install:${install}`)).toBe(false)
    expect(await store.count(`ev:${other}:`)).toBe(1)
  })

  test("the delete route answers with how much went", async () => {
    const store = memoryStore()
    await record(store, (validate(heartbeat()) as any).event)
    const outcome = await handle(store, {
      method: "DELETE",
      url: `https://collector.test/v1/install/${install}`,
      body: "",
    })
    expect(outcome).toEqual({ kind: "forgotten", status: 200, removed: 1 })
  })
})
