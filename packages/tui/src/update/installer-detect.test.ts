import { describe, expect, test } from "bun:test"
import { detectInstaller, mentionsPackage, type RunResult } from "./installer-detect"

const PACKAGE = "codo-ai"

// The real output shapes, taken from what each manager prints. Exit codes are what they actually return, including the
// non-zero npm case that made the old check fail.
const shapes: Record<string, RunResult> = {
  "npm global on Windows": {
    code: 0,
    stdout: "C:\\Users\\Mohamed\\AppData\\Roaming\\npm\n`-- codo-ai@3.1.5\n",
    stderr: "",
  },
  "npm global on Linux": {
    code: 0,
    stdout: "/usr/local/lib\n`-- codo-ai@3.1.5\n",
    stderr: "",
  },
  "npm global with an extraneous package": {
    code: 1,
    stdout: "/usr/local/lib\n+-- codo-ai@3.1.5\n`-- some-other-tool@1.0.0 extraneous\n",
    stderr: "npm error extraneous: some-other-tool@1.0.0\n",
  },
  "pnpm global": {
    code: 0,
    stdout: "/home/u/.local/share/pnpm/global/5\n+-- codo-ai 3.1.5\n",
    stderr: "",
  },
  "bun global": {
    code: 0,
    stdout: "/home/u/.bun/install/global node_modules (3)\n└── codo-ai@3.1.5\n",
    stderr: "",
  },
  "manual or self-compiled binary": {
    code: 1,
    stdout: "/usr/local/lib\n`-- (empty)\n",
    stderr: "",
  },
  "manager not installed at all": {
    code: 1,
    stdout: "",
    stderr: "spawn npm ENOENT",
    failedToStart: true,
  },
}

const fake = (result: RunResult) => ({ run: async () => result })

describe("installer detection", () => {
  test("an npm global install on Windows is detected", async () => {
    const found = await detectInstaller(PACKAGE, fake(shapes["npm global on Windows"]!))
    expect(found?.name).toBe("npm")
  })

  test("an npm global install on Linux is detected", async () => {
    const found = await detectInstaller(PACKAGE, fake(shapes["npm global on Linux"]!))
    expect(found?.name).toBe("npm")
  })

  test("a non-zero exit with the package still listed is detected", async () => {
    const found = await detectInstaller(PACKAGE, fake(shapes["npm global with an extraneous package"]!))
    expect(found?.name).toBe("npm")
  })

  test("a pnpm global install is detected", async () => {
    const found = await detectInstaller(PACKAGE, fake(shapes["pnpm global"]!))
    expect(found?.name).toBe("npm")
  })

  test("a bun global install is detected", async () => {
    const found = await detectInstaller(PACKAGE, fake(shapes["bun global"]!))
    expect(found?.name).toBe("npm")
  })

  test("a manual binary reports no manager, so the message is correct", async () => {
    const found = await detectInstaller(PACKAGE, fake(shapes["manual or self-compiled binary"]!))
    expect(found).toBeUndefined()
  })

  test("a manager that is not installed reports no manager", async () => {
    expect(mentionsPackage(shapes["manager not installed at all"]!, PACKAGE)).toBe(false)
    expect(await detectInstaller(PACKAGE, fake(shapes["manager not installed at all"]!))).toBeUndefined()
  })

  test("each manager is tried in order until one answers", async () => {
    const seen: string[] = []
    const found = await detectInstaller(PACKAGE, {
      run: async (command) => {
        seen.push(command[0]!)
        return command[0] === "pnpm" ? shapes["pnpm global"]! : shapes["manual or self-compiled binary"]!
      },
    })
    expect(seen).toEqual(["npm", "pnpm"])
    expect(found?.name).toBe("pnpm")
  })
})
