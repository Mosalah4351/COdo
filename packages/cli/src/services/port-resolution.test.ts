import { describe, expect, test } from "bun:test"
import { decide, resolvePort, type HeldPort } from "./port-resolution"

const held = (value: HeldPort) => async () => value

describe("port resolution", () => {
  test("a clean machine takes the port it wants", () => {
    expect(decide({ port: 28894, version: "3.1.7", held: { kind: "free" } })).toEqual({ action: "take", port: 28894, reason: "free" })
  })

  test("a same-version COdo already serving is reused, not restarted", () => {
    expect(decide({ port: 28894, version: "3.1.7", held: { kind: "codo", version: "3.1.7" } })).toEqual({
      action: "reuse",
      port: 28894,
      version: "3.1.7",
    })
  })

  test("an older COdo or an opencode-identity stray holding the port is replaced", async () => {
    const resolution = await resolvePort({ current: 28894, version: "3.1.7", hostname: "127.0.0.1", probe: held({ kind: "codo", version: "3.1.5" }) })
    expect(resolution).toEqual({ action: "take", port: 28894, reason: "replace" })
  })

  test("a COdo behind a password is still ours, so it is replaced rather than left blocking", async () => {
    const resolution = await resolvePort({ current: 28894, version: "3.1.7", hostname: "127.0.0.1", probe: held({ kind: "codo" }) })
    expect(resolution).toEqual({ action: "take", port: 28894, reason: "replace" })
  })

  test("an unrelated program on the port makes COdo move, never kill it", async () => {
    const resolution = await resolvePort({
      current: 28894,
      version: "3.1.7",
      hostname: "127.0.0.1",
      probe: held({ kind: "other" }),
      free: async () => 28895,
    })
    expect(resolution).toEqual({ action: "move", port: 28895, from: 28894 })
  })

  test("nothing free beside it fails with a sentence, not a crash", async () => {
    const resolution = await resolvePort({
      current: 28894,
      version: "3.1.7",
      hostname: "127.0.0.1",
      probe: held({ kind: "other" }),
      free: async () => undefined,
    })
    expect(resolution.action).toBe("fail")
  })
})
