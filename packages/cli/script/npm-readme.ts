#!/usr/bin/env bun

// Writes the README that ships inside the npm package. The repo README is written for GitHub, where relative asset
// paths resolve; on the npm page they do not, so every relative image and the LICENSE link become absolute URLs
// pointing at this exact commit.
import path from "node:path"

const root = path.resolve(import.meta.dir, "../../..")
const target = process.argv[2]
if (!target) throw new Error("Usage: bun run script/npm-readme.ts <output path>")

const repository = "https://github.com/Mosalah4351/COdo"
const ref =
  process.env.OPENCODE_NPM_README_REF ??
  (await Bun.$`git rev-parse HEAD`.text().then((value) => value.trim()))
const raw = `${repository.replace("github.com", "raw.githubusercontent.com")}/${ref}`
const blob = `${repository}/blob/${ref}`

const text = await Bun.file(path.join(root, "README.md")).text()

const rewritten = text
  // <img src="docs/web/home.png"> and friends
  .replace(/(\ssrc=")(?!https?:)([^"]+)(")/g, (_match, before, asset, after) => `${before}${raw}/${asset}${after}`)
  // markdown images ![alt](path)
  .replace(/(!\[[^\]]*]\()(?!https?:)([^)]+)(\))/g, (_match, before, asset, after) => `${before}${raw}/${asset}${after}`)
  // relative links such as (LICENSE) or (CONTRIBUTING.md)
  .replace(/(\]\()(?!https?:|#|mailto:)([^)]+)(\))/g, (_match, before, link, after) => {
    if (link.startsWith("assets/") || link.startsWith("docs/")) return `${before}${raw}/${link}${after}`
    return `${before}${blob}/${link}${after}`
  })

await Bun.write(target, rewritten)
console.log(`npm README written to ${target} (${rewritten.length} chars, ref ${ref})`)
