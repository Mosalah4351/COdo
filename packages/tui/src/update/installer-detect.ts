import { spawn } from "node:child_process"

// Which package manager owns this COdo install, so /update knows whether it may run the install itself.
//
// The old detection ran each manager's global listing and required exit code 0 with the package name in stdout. Three
// real shapes broke that: on Windows `spawn("npm", ...)` cannot start npm.cmd without a shell, so every probe died with
// ENOENT and an npm global install was reported as "not installed with npm"; `npm ls -g` exits non-zero when the global
// tree holds anything extraneous while still listing codo-ai; and `bun pm ls -g` prints a tree where the name is not the
// first token. So the probe asks two questions instead: did the manager run, and did its output name the package.

export type Installer = {
  readonly name: string
  readonly probe: readonly string[]
  readonly install: (version: string) => readonly string[]
}

export type RunResult = { code: number; stdout: string; stderr: string; failedToStart?: boolean }

export function installers(pkg: string): readonly Installer[] {
  return [
    { name: "npm", probe: ["npm", "ls", "-g", "--depth=0", pkg], install: (version) => ["npm", "install", "-g", `${pkg}@${version}`] },
    { name: "pnpm", probe: ["pnpm", "list", "-g", "--depth=0", pkg], install: (version) => ["pnpm", "add", "-g", `${pkg}@${version}`] },
    { name: "bun", probe: ["bun", "pm", "ls", "-g"], install: (version) => ["bun", "add", "-g", `${pkg}@${version}`] },
  ]
}

export function run(command: readonly string[], timeout: number, platform = process.platform): Promise<RunResult> {
  return new Promise<RunResult>((resolve) => {
    // The .cmd shims on Windows need a shell; without it the probe never starts there.
    const child = spawn(command[0], command.slice(1), {
      stdio: ["ignore", "pipe", "pipe"],
      shell: platform === "win32",
    })
    let stdout = ""
    let stderr = ""
    const timer = setTimeout(() => child.kill(), timeout)
    child.stdout.on("data", (chunk) => (stdout += String(chunk)))
    child.stderr.on("data", (chunk) => (stderr += String(chunk)))
    child.on("error", (error) => {
      clearTimeout(timer)
      resolve({ code: 1, stdout, stderr: stderr || error.message, failedToStart: true })
    })
    child.on("close", (code) => {
      clearTimeout(timer)
      resolve({ code: code ?? 1, stdout, stderr })
    })
  })
}

/** True when a probe's output names this package, whatever the manager's exit code was. */
export function mentionsPackage(result: RunResult, pkg: string) {
  if (result.failedToStart) return false
  return `${result.stdout}\n${result.stderr}`.includes(pkg)
}

export async function detectInstaller(
  pkg: string,
  deps: { run: (command: readonly string[], timeout: number) => Promise<RunResult> } = { run: (c, t) => run(c, t) },
): Promise<Installer | undefined> {
  for (const candidate of installers(pkg)) {
    const result = await deps.run(candidate.probe, 20_000)
    if (mentionsPackage(result, pkg)) return candidate
  }
  return undefined
}
