#!/usr/bin/env bun
// Checks that every skill id the routing prompts name is a skill the registry actually has.
// Run: bun script/check-skills.ts   (exit code 1 on a mismatch)
import { readdir, readFile } from "node:fs/promises"
import path from "node:path"

const repo = path.resolve(import.meta.dirname, "..")
const skillsRoot = path.join(repo, "packages/core/codo-skills")
const agentsRoot = path.join(repo, "packages/core/codo-agents")

async function skillFiles(dir: string, found: string[] = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) await skillFiles(full, found)
    else if (entry.name === "SKILL.md") found.push(full)
  }
  return found
}

const registry = new Set<string>()
for (const file of await skillFiles(skillsRoot)) {
  const text = await readFile(file, "utf8")
  const name = text.match(/^---[\s\S]*?^name:\s*(.+)$/m)?.[1]?.trim().replace(/^["']|["']$/g, "")
  if (name) registry.add(name)
}

// "file.ts:42" style code references are not skill ids.
const codeReference = /^(ts|js|tsx|jsx|md|json|yaml|yml|sh|py|rs|go):\d+$/
const routed = new Map<string, Set<string>>()
for (const file of await readdir(agentsRoot)) {
  if (!file.endsWith(".txt")) continue
  const text = await readFile(path.join(agentsRoot, file), "utf8")
  // A slash command such as /gsd:new-project is not a skill id; a skill id stands on its own.
  for (const match of text.matchAll(/(?<![/\w])([a-z][a-z0-9-]*:[a-z0-9][a-z0-9-]*)\b/g)) {
    if (codeReference.test(match[1])) continue
    if (!routed.has(match[1])) routed.set(match[1], new Set())
    routed.get(match[1])!.add(file)
  }
}

const missing = [...routed].filter(([id]) => !registry.has(id))
console.log(`registry skills: ${registry.size}`)
console.log(`skill ids named by routing: ${routed.size}`)
console.log(`routed but not in the registry: ${missing.length}`)
for (const [id, files] of missing.sort()) console.log(`  ${id}  (${[...files].join(", ")})`)
process.exit(missing.length === 0 ? 0 : 1)
