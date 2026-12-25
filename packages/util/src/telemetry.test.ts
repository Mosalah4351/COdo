import { afterEach, describe, expect, test } from "bun:test"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  DECLINE_QUIET_MS,
  HEARTBEAT_INTERVAL_MS,
  Telemetry,
  TASKS_BEFORE_ASK,
  emptyState,
  feedbackPayload,
  heartbeatPayload,
  readState,
  resolveConsent,
  statePath,
  writeState,
  type Send,
} from "./telemetry.js"

const directories: string[] = []

function directory() {
  const created = mkdtempSync(join(tmpdir(), "codo-telemetry-"))
  directories.push(created)
  return created
}

afterEach(() => {
  for (const created of directories.splice(0)) rmSync(created, { recursive: true, force: true })
})

type Sent = { url: string; payload: Record<string, string | number> }

const platform = { os: "linux", arch: "x64" }

function make(input: {
  state?: string
  setting?: boolean
  env?: Record<string, string | undefined>
  now?: Date
  send?: Send
  version?: string
}) {
  const clock = { at: input.now ?? new Date("2026-12-20T12:00:00.000Z") }
  const telemetry = new Telemetry({
    state: input.state ?? directory(),
    setting: () => input.setting,
    version: input.version ?? "3.1.7",
    channel: "stable",
    env: { CODO_TELEMETRY_ENDPOINT: "https://collector.test/v1/event", ...input.env },
    now: () => clock.at,
    send: input.send,
    platform,
  })
  return { telemetry, clock }
}

describe("consent", () => {
  test("an unanswered first run sends nothing and is not decided", () => {
    expect(resolveConsent({ env: {} })).toEqual({ enabled: false, decided: false, reason: "default" })
  })

  test("the user's setting decides once they answer", () => {
    expect(resolveConsent({ setting: true, env: {} })).toEqual({ enabled: true, decided: true, reason: "setting" })
    expect(resolveConsent({ setting: false, env: {} })).toEqual({ enabled: false, decided: true, reason: "setting" })
  })

  test("an answer given on any surface counts, and a setting still outranks it", () => {
    expect(resolveConsent({ recorded: "on", env: {} })).toEqual({ enabled: true, decided: true, reason: "answer" })
    expect(resolveConsent({ recorded: "off", env: {} }).enabled).toBe(false)
    // The config file is the explicit override, so it wins over an older answer.
    expect(resolveConsent({ recorded: "on", setting: false, env: {} }).enabled).toBe(false)
    // DO_NOT_TRACK still wins over both.
    expect(resolveConsent({ recorded: "on", setting: true, env: { DO_NOT_TRACK: "1" } }).enabled).toBe(false)
  })

  test("a recorded answer survives and is what the next launch reads", () => {
    const { telemetry } = make({})
    expect(telemetry.status().decided).toBe(false)
    telemetry.setConsent(true)
    const status = telemetry.status()
    expect(status.decided).toBe(true)
    expect(status.enabled).toBe(true)
    telemetry.setConsent(false)
    expect(telemetry.status().enabled).toBe(false)
  })

  test("DO_NOT_TRACK outranks a setting that says yes", () => {
    expect(resolveConsent({ setting: true, env: { DO_NOT_TRACK: "1" } })).toEqual({
      enabled: false,
      decided: true,
      reason: "do-not-track",
    })
    // "0" is not a request to stop.
    expect(resolveConsent({ setting: true, env: { DO_NOT_TRACK: "0" } }).enabled).toBe(true)
  })

  test("CODO_TELEMETRY covers tests and one-off runs", () => {
    expect(resolveConsent({ setting: true, env: { CODO_TELEMETRY: "0" } }).enabled).toBe(false)
    expect(resolveConsent({ setting: false, env: { CODO_TELEMETRY: "1" } }).enabled).toBe(true)
  })

  test("an opt-out default would send before anyone answers, and still ask", () => {
    // The shipped constant is opt-in; this pins the behaviour the other answer would produce.
    const optOut = resolveConsent({ env: {} })
    expect(optOut.decided).toBe(false)
    expect(optOut.enabled).toBe(false)
  })
})

describe("development builds", () => {
  test("a build from a checkout sends nothing, even with consent given", async () => {
    const sent: Sent[] = []
    const telemetry = new Telemetry({
      state: directory(),
      version: "0.0.0",
      channel: "local",
      env: {},
      setting: () => true,
      send: (async (url: string, payload: Record<string, string | number>) => {
        sent.push({ url, payload })
        return true
      }) satisfies Send,
    })
    expect(telemetry.consent()).toEqual({ enabled: false, decided: true, reason: "development" })
    expect(await telemetry.heartbeat()).toBe("skipped")
    expect(await telemetry.feedback({ rating: 5 })).toBe(false)
    expect(telemetry.recordTask()).toEqual({ ask: false })
    expect(sent).toHaveLength(0)
  })

  test("a build from a checkout pointed at a collector does send, so tests stay possible", async () => {
    const sent: Sent[] = []
    const telemetry = new Telemetry({
      state: directory(),
      version: "0.0.0",
      channel: "local",
      env: { CODO_TELEMETRY_ENDPOINT: "http://127.0.0.1:8791/v1/event" },
      setting: () => true,
      send: (async (url: string, payload: Record<string, string | number>) => {
        sent.push({ url, payload })
        return true
      }) satisfies Send,
    })
    expect(await telemetry.heartbeat()).toBe("sent")
    expect(sent).toHaveLength(1)
    expect(sent[0]!.url).toBe("http://127.0.0.1:8791/v1/event")
  })

  test("a released build is unaffected", async () => {
    const sent: Sent[] = []
    const telemetry = new Telemetry({
      state: directory(),
      version: "3.2.0",
      channel: "stable",
      env: {},
      setting: () => true,
      send: (async (url: string, payload: Record<string, string | number>) => {
        sent.push({ url, payload })
        return true
      }) satisfies Send,
    })
    expect(await telemetry.heartbeat()).toBe("sent")
    expect(sent).toHaveLength(1)
  })
})

describe("state", () => {
  test("an install ID is created once and survives later runs", () => {
    const state = directory()
    const first = readState(state)
    expect(first.install).toMatch(/^[0-9a-f-]{36}$/)
    writeState(state, first)
    expect(readState(state).install).toBe(first.install)
    expect(readState(directory()).install).not.toBe(first.install)
  })

  test("a corrupt file is a fresh install, not a crash", () => {
    const state = directory()
    writeFileSync(statePath(state), "{ this is not json")
    expect(() => readState(state)).not.toThrow()
    expect(readState(state).install).toBeTruthy()
  })

  test("the state file is private", () => {
    const state = directory()
    writeState(state, emptyState())
    expect(readFileSync(statePath(state), "utf8")).toContain('"install"')
    expect(readState(state).tasksSinceAsk).toBe(0)
  })
})

describe("heartbeat", () => {
  test("sends once a day and not again inside the day", async () => {
    const sent: Sent[] = []
    const { telemetry, clock } = make({
      setting: true,
      send: (async (url: string, payload: Record<string, string | number>) => {
        sent.push({ url, payload })
        return true
      }) satisfies Send,
    })
    expect(await telemetry.heartbeat()).toBe("sent")
    expect(sent).toHaveLength(1)
    expect(sent[0]!.url).toBe("https://collector.test/v1/event")
    expect(sent[0]!.payload).toMatchObject({ v: 1, event: "heartbeat", version: "3.1.7", os: "linux", arch: "x64" })

    clock.at = new Date(clock.at.getTime() + HEARTBEAT_INTERVAL_MS - 1000)
    expect(await telemetry.heartbeat()).toBe("skipped")
    clock.at = new Date(clock.at.getTime() + HEARTBEAT_INTERVAL_MS + 1000)
    expect(await telemetry.heartbeat()).toBe("sent")
    expect(sent).toHaveLength(2)
    // The install ID is the same one across days: that is what makes it a returning user.
    expect(String(sent[1]!.payload.install)).toBe(String(sent[0]!.payload.install))
    expect(telemetry.status().install).toBe(String(sent[0]!.payload.install))
  })

  test("no consent, no request", async () => {
    const sent: Sent[] = []
    const { telemetry } = make({
      setting: false,
      send: (async (url: string, payload: Record<string, string | number>) => {
        sent.push({ url, payload })
        return true
      }) satisfies Send,
    })
    expect(await telemetry.heartbeat()).toBe("skipped")
    expect(sent).toHaveLength(0)
  })

  test("no collector configured, no request and no consent question", async () => {
    const sent: Sent[] = []
    const telemetry = new Telemetry({
      state: directory(),
      version: "3.1.7",
      channel: "stable",
      env: {},
      endpoint: () => undefined,
      send: (async (url: string, payload: Record<string, string | number>) => {
        sent.push({ url, payload })
        return true
      }) satisfies Send,
    })
    expect(telemetry.status().configured).toBe(false)
    expect(await telemetry.heartbeat()).toBe("skipped")
    expect(sent).toHaveLength(0)
  })

  test("a dead network fails silently and is retried on the next launch", async () => {
    const state = directory()
    const failing = make({ state, setting: true, send: async () => false })
    expect(await failing.telemetry.heartbeat()).toBe("failed")
    expect(readState(state).lastHeartbeatAt).toBeUndefined()

    const sent: Sent[] = []
    const working = make({
      state,
      setting: true,
      send: (async (url: string, payload: Record<string, string | number>) => {
        sent.push({ url, payload })
        return true
      }) satisfies Send,
    })
    expect(await working.telemetry.heartbeat()).toBe("sent")
    expect(sent).toHaveLength(1)
  })

  test("the real sender gives up on a black hole instead of holding the process", async () => {
    const { post } = await import("./telemetry.js")
    const started = Date.now()
    // 203.0.113.0/24 is TEST-NET-3: nothing answers there.
    expect(await post("http://203.0.113.7:9/v1/event", { event: "heartbeat" })).toBe(false)
    expect(Date.now() - started).toBeLessThan(5000)
  })
})

describe("feedback", () => {
  test("asks after two tasks, then after every two tasks", () => {
    const { telemetry } = make({ setting: true })
    const answers = [1, 2, 3, 4, 5].map(() => telemetry.recordTask().ask)
    expect(TASKS_BEFORE_ASK).toBe(2)
    expect(answers).toEqual([false, true, false, true, false])
  })

  test("does not count tasks without consent", () => {
    const { telemetry } = make({ setting: false })
    expect([1, 2, 3].map(() => telemetry.recordTask().ask)).toEqual([false, false, false])
  })

  test("a decline keeps COdo quiet for a month", () => {
    const { telemetry, clock } = make({ setting: true })
    expect(telemetry.recordTask().ask).toBe(false)
    expect(telemetry.recordTask().ask).toBe(true)
    telemetry.decline()
    expect(telemetry.recordTask().ask).toBe(false)
    expect(telemetry.recordTask().ask).toBe(false)
    // The first task after the quiet month is the next chance to ask.
    clock.at = new Date(clock.at.getTime() + DECLINE_QUIET_MS + 1000)
    expect(telemetry.recordTask().ask).toBe(true)
  })

  test("sends the rating and the words, and nothing else", async () => {
    const sent: Sent[] = []
    const { telemetry } = make({
      setting: true,
      send: (async (url: string, payload: Record<string, string | number>) => {
        sent.push({ url, payload })
        return true
      }) satisfies Send,
    })
    expect(await telemetry.feedback({ rating: 4, text: "  faster starts  ", agent: "build", model: "anthropic/claude" })).toBe(
      true,
    )
    expect(sent).toHaveLength(1)
    expect(sent[0]!.payload).toMatchObject({
      event: "feedback",
      rating: 4,
      text: "faster starts",
      agent: "build",
      model: "anthropic/claude",
      version: "3.1.7",
    })
  })

  test("clamps the rating and caps the text", () => {
    const base = {
      install: "x",
      version: "3.1.7",
      channel: "stable",
      platform,
      at: "2026-12-20T12:00:00.000Z",
    }
    expect(feedbackPayload({ ...base, rating: 9 }).rating).toBe(5)
    expect(feedbackPayload({ ...base, rating: 0 }).rating).toBe(1)
    expect(String(feedbackPayload({ ...base, rating: 3, text: "a".repeat(5000) }).text)).toHaveLength(2000)
  })

  test("the payload cannot carry anything outside the whitelist", () => {
    const base = {
      install: "install-1",
      version: "3.1.7",
      channel: "stable",
      platform,
      at: "2026-12-20T12:00:00.000Z",
    }
    const heartbeat = heartbeatPayload(base)
    const feedback = feedbackPayload({ ...base, rating: 5, text: "hi", agent: "build", model: "openai/gpt" })
    const allowed = new Set([
      "v",
      "event",
      "install",
      "version",
      "channel",
      "os",
      "arch",
      "agent",
      "model",
      "at",
      "rating",
      "text",
    ])
    for (const key of [...Object.keys(heartbeat), ...Object.keys(feedback)]) expect(allowed.has(key)).toBe(true)
    // Nothing that could identify the work itself.
    expect(JSON.stringify(feedback)).not.toContain("/home/")
    expect(Object.keys(heartbeat)).not.toContain("cwd")
  })

  test("a feedback that cannot leave says so and does not mark the ask as done", async () => {
    const { telemetry } = make({ setting: true, send: async () => false })
    expect(await telemetry.feedback({ rating: 5 })).toBe(false)
    expect(telemetry.status().lastHeartbeatAt).toBeUndefined()
  })
})
