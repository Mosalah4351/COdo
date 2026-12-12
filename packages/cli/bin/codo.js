#!/usr/bin/env node

// COdo launcher. npm installs this package plus the one platform package that matches the machine, and this script
// runs that binary. It deliberately has no install lifecycle scripts: nothing is copied at install time, so a plain
// `npm install -g codo-ai` works even when npm blocks package scripts (npm 12 blocks them by default).
const childProcess = require("node:child_process")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")

const forwardedSignals =
  process.platform === "win32" ? ["SIGINT", "SIGTERM", "SIGHUP"] : ["SIGINT", "SIGTERM", "SIGHUP", "SIGUSR1"]

const platform = { darwin: "darwin", linux: "linux", win32: "windows" }[os.platform()] ?? os.platform()
const arch = { x64: "x64", arm64: "arm64", arm: "arm" }[os.arch()] ?? os.arch()
const executable = platform === "windows" ? "codo.exe" : "codo"
const base = `codo-cli-${platform}-${arch}`

function supportsAvx2() {
  if (arch !== "x64") return false
  if (platform === "linux") {
    try {
      return /(^|\s)avx2(\s|$)/i.test(fs.readFileSync("/proc/cpuinfo", "utf8"))
    } catch {
      return false
    }
  }
  if (platform === "darwin") {
    try {
      const result = childProcess.spawnSync("sysctl", ["-n", "hw.optional.avx2_0"], { encoding: "utf8", timeout: 1500 })
      return result.status === 0 && (result.stdout || "").trim() === "1"
    } catch {
      return false
    }
  }
  if (platform === "windows") {
    const script =
      '(Add-Type -MemberDefinition "[DllImport(""kernel32.dll"")] public static extern bool IsProcessorFeaturePresent(int ProcessorFeature);" -Name Kernel32 -Namespace Win32 -PassThru)::IsProcessorFeaturePresent(40)'
    for (const shell of ["powershell.exe", "pwsh.exe", "pwsh", "powershell"]) {
      try {
        const result = childProcess.spawnSync(shell, ["-NoProfile", "-NonInteractive", "-Command", script], {
          encoding: "utf8",
          timeout: 3000,
          windowsHide: true,
        })
        if (result.status !== 0) continue
        const output = (result.stdout || "").trim().toLowerCase()
        if (output === "true" || output === "1") return true
        if (output === "false" || output === "0") return false
      } catch {
        continue
      }
    }
  }
  return false
}

function isMusl() {
  if (platform !== "linux") return false
  try {
    if (fs.existsSync("/etc/alpine-release")) return true
    const result = childProcess.spawnSync("ldd", ["--version"], { encoding: "utf8" })
    return `${result.stdout || ""}${result.stderr || ""}`.toLowerCase().includes("musl")
  } catch {
    return false
  }
}

// Every package name that could hold a binary for this machine, best match first. npm only installs the ones whose
// os/cpu fields match, so a name that is not installed is simply skipped.
function candidates() {
  const baseline = arch === "x64" && !supportsAvx2()
  if (platform === "linux") {
    const musl = isMusl()
    if (arch === "x64")
      return musl
        ? [`${base}-musl`, `${base}-baseline-musl`, base, `${base}-baseline`]
        : [base, `${base}-baseline`, `${base}-musl`, `${base}-baseline-musl`]
    return [`${base}-musl`, base]
  }
  if (arch === "x64") return baseline ? [`${base}-baseline`, base] : [base, `${base}-baseline`]
  // Windows 11 on ARM64 can still run the x64 binary under emulation when the native one is missing.
  if (platform === "windows" && arch === "arm64") return [base, `codo-cli-windows-x64-baseline`, `codo-cli-windows-x64`]
  return [base]
}

function locate() {
  for (const name of candidates()) {
    try {
      const manifest = require.resolve(`${name}/package.json`)
      const binary = path.join(path.dirname(manifest), "bin", executable)
      if (fs.existsSync(binary)) return binary
    } catch {}
  }
  return undefined
}

const binary = process.env.OPENCODE_BIN_PATH || locate()
if (!binary) {
  const names = candidates()
  console.error(
    [
      `COdo has no binary installed for ${platform}-${arch}.`,
      `Expected one of: ${names.map((name) => `"${name}"`).join(", ")}.`,
      `Install it yourself with: npm install -g ${names[0]}`,
    ].join("\n"),
  )
  process.exit(1)
}

const child = childProcess.spawn(binary, process.argv.slice(2), { stdio: "inherit" })
child.on("error", (error) => {
  console.error(error.message)
  process.exit(1)
})
const forwarders = {}
for (const signal of forwardedSignals) {
  forwarders[signal] = () => {
    try {
      child.kill(signal)
    } catch {}
  }
  process.on(signal, forwarders[signal])
}
child.on("exit", (code, signal) => {
  for (const forwarded of forwardedSignals) process.removeListener(forwarded, forwarders[forwarded])
  if (signal) return process.kill(process.pid, signal)
  process.exit(typeof code === "number" ? code : 0)
})
