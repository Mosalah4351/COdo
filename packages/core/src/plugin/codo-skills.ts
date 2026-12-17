export * as CodoSkillsPlugin from "./codo-skills.js"

import { define } from "@opencode/plugin/effect/plugin"
import path from "path"
import fs from "fs"
import { fileURLToPath } from "url"
import { Effect } from "effect"
import { Skill } from "../skill.js"
import { SkillFile } from "../config/plugin/skill-file.js"
import { files as bundled } from "./codo-skills.data.js"

// COdo ships its own skill library (business, compose, security, research...) as plain SKILL.md folders.
// Bundles nest skills inside skills (business/sales/workflows/...), so this walks the whole tree instead of
// stopping at the first SKILL.md the way the stock directory scan does.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../codo-skills")

function find(dir: string, out: string[] = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) find(full, out)
    else if (entry.name === "SKILL.md") out.push(full)
  }
  return out
}

export function load() {
  const skills: Skill.Info[] = []
  const seen = new Set<string>()
  // A source checkout reads the folder; a compiled binary has no folder beside it, so it reads the same files
  // baked in at build time. Both paths register every skill the same way, so routing and the loadable list agree.
  const sources = fs.existsSync(root)
    ? find(root)
        .sort()
        .map((file) => ({ directory: path.dirname(file), file, content: fs.readFileSync(file, "utf8") }))
    : bundled.map((item) => {
        const directory = path.join(root, item.dir)
        return { directory, file: path.join(directory, "SKILL.md"), content: item.content }
      })
  for (const source of sources) {
    const parsed = SkillFile.parse(source.directory, source.file, source.content)
    if (parsed._tag !== "Parsed") continue
    // The frontmatter name is unique across bundles ("business:arxiv"); the folder name is not.
    const id = String(parsed.skill.name)
    if (seen.has(id)) continue
    seen.add(id)
    skills.push({ ...parsed.skill, id: Skill.ID.make(id) })
  }
  return skills
}

export const Plugin = define({
  id: "codo.skills",
  effect: Effect.fn(function* (ctx) {
    const skills = yield* Effect.sync(load)
    yield* ctx.skill.transform((editor) => {
      for (const skill of skills) editor.add(skill)
    })
  }),
})
