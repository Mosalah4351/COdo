#!/usr/bin/env node
// The COdo launcher. It resolves the platform package installed next to it and runs that binary, so the command
// works whether or not install scripts ran. Nothing is copied over this file: an install with scripts disabled,
// which is the default on plenty of machines, behaves exactly like one with them.
import { spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import os from "node:os"
import path from "node:path"

const require = createRequire(import.meta.url)

const platform = { darwin: "darwin", linux: "linux", win32: "windows" }[os.platform()] ?? os.platform()
const arch = { x64: "x64", arm64: "arm64" }[os.arch()] ?? os.arch()
const executable = platform === "windows" ? "codo.exe" : "codo"

function isMusl() {
  if (platform !== "linux") return false
  try {
    return readFileSync("/proc/self/maps", "utf8").includes("ld-musl-")
  } catch {
    return existsSync("/lib/ld-musl-x86_64.so.1") || existsSync("/lib/ld-musl-aarch64.so.1")
  }
}

function supportsAvx2() {
  if (arch !== "x64") return false
  if (platform === "linux") {
    try {
      return /(^|\s)avx2(\s|$)/i.test(readFileSync("/proc/cpuinfo", "utf8"))
    } catch {
      return false
    }
  }
  if (platform === "darwin") {
    const result = spawnSync("sysctl", ["-n", "hw.optional.avx2_0"], { encoding: "utf8", timeout: 1500 })
    return result.status === 0 && (result.stdout || "").trim() === "1"
  }
  return false
}

// Most specific first: the libc and CPU variant that matches this machine, then the plain target.
const suffixes = []
if (platform === "linux") {
  const libc = isMusl() ? "-musl" : ""
  if (arch === "x64" && !supportsAvx2()) suffixes.push(`-${arch}-baseline${libc}`)
  suffixes.push(`-${arch}${libc}`)
  if (libc) suffixes.push(`-${arch}`)
  else if (arch === "x64") suffixes.push(`-${arch}-baseline`)
} else {
  if (arch === "x64" && !supportsAvx2()) suffixes.push(`-${arch}-baseline`)
  suffixes.push(`-${arch}`)
  if (arch === "x64") suffixes.push(`-${arch}-baseline`)
}

let target
for (const suffix of suffixes) {
  const name = `codo-cli-${platform}${suffix}`
  let directory
  try {
    directory = path.dirname(require.resolve(`${name}/package.json`))
  } catch {
    continue
  }
  const candidate = path.join(directory, "bin", executable)
  if (existsSync(candidate)) {
    target = candidate
    break
  }
}

if (!target) {
  process.stderr.write(
    `COdo could not find its binary for ${platform}-${arch}.\n` +
      `Reinstall it with: npm install -g codo-ai\n`,
  )
  process.exit(1)
}

// No shell, so a path with spaces in it needs no quoting and no escaping on any platform.
const result = spawnSync(target, process.argv.slice(2), { stdio: "inherit" })
if (result.error) {
  process.stderr.write(`COdo could not start ${target}: ${result.error.message}\n`)
  process.exit(1)
}
process.exit(result.status ?? 0)
