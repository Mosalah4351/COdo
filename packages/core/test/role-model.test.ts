import { describe, expect, test } from "bun:test"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { configFile, readModel, writeModel } from "../src/plugin/codo/role-model.js"

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "codo-role-model-"))

describe("role model config", () => {
  test("writes a model into a fresh config and reads it back", () => {
    const directory = temp()
    const file = configFile(directory)
    expect(path.basename(file)).toBe("opencode.json")
    writeModel(file, "judge", "openrouter/deepseek/deepseek-chat")
    expect(readModel(file, "judge")).toBe("openrouter/deepseek/deepseek-chat")
    expect(JSON.parse(fs.readFileSync(file, "utf8"))).toEqual({
      agents: { judge: { model: "openrouter/deepseek/deepseek-chat" } },
    })
  })

  test("keeps the rest of the file, including comments and other agents", () => {
    const directory = temp()
    const file = path.join(directory, "opencode.jsonc")
    fs.writeFileSync(
      file,
      ['{', '  // keep me', '  "theme": "codo",', '  "agents": {', '    "compose": { "model": "a/b" }', '  }', '}', ''].join(
        "\n",
      ),
    )
    writeModel(file, "sensei", "c/d")
    const text = fs.readFileSync(file, "utf8")
    expect(text).toContain("// keep me")
    expect(readModel(file, "compose")).toBe("a/b")
    expect(readModel(file, "sensei")).toBe("c/d")
  })

  test("prefers the config file that already exists", () => {
    const directory = temp()
    fs.writeFileSync(path.join(directory, "codo.jsonc"), "{}\n")
    expect(path.basename(configFile(directory))).toBe("codo.jsonc")
  })

  test("reads the object form of a selection and clears it", () => {
    const directory = temp()
    const file = path.join(directory, "opencode.json")
    fs.writeFileSync(file, JSON.stringify({ agents: { judge: { model: { providerID: "p", model: "m" } } } }))
    expect(readModel(file, "judge")).toBe("p/m")
    writeModel(file, "judge", undefined)
    expect(readModel(file, "judge")).toBeUndefined()
  })

  test("an absent file reads as no model", () => {
    expect(readModel(path.join(temp(), "missing.json"), "judge")).toBeUndefined()
  })
})
