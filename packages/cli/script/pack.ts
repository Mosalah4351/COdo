#!/usr/bin/env bun
import { $ } from "bun"
import pkg from "../package.json"
import { Script } from "@opencode/script"
import { archiveDir, npmDir } from "@opencode/script/pack"
import { existsSync } from "fs"
import { chmod, mkdir, rm, utimes } from "node:fs/promises"
import path from "node:path"

// Packs the built CLI (dist/) into npm tarballs in dist/npm and standalone archives in dist/archives at
// the repository root. The release workflow signs the macOS and Windows packages and archives afterwards.
const dir = path.resolve(import.meta.dir, "..")
const root = path.join(dir, "dist")
process.chdir(dir)
await mkdir(npmDir, { recursive: true })
await mkdir(archiveDir, { recursive: true })

await packDistribution({
  root,
  name: pkg.name,
  command: "codo",
  binary: "codo",
  packagePrefix: "codo-cli-",
  archive: (target) => target.startsWith("linux-"),
})
if (existsSync(path.join(root, "node"))) {
  await packDistribution({
    root: path.join(root, "node"),
    name: "@opencode/cli-node",
    command: "opencode2-node",
    binary: "opencode2-node",
    packagePrefix: "@opencode/cli-node-",
    archive: () => true,
  })
}

async function packDistribution(input: {
  root: string
  name: string
  command: string
  legacyCommand?: string
  binary: string
  packagePrefix: string
  archive: (target: string) => boolean
}) {
  const binaries: Record<string, string> = {}
  for (const filepath of new Bun.Glob("*/package.json").scanSync({ cwd: input.root })) {
    const item = await Bun.file(`${input.root}/${filepath}`).json()
    if (!item.name.startsWith(input.packagePrefix)) continue
    binaries[item.name] = item.version
  }
  console.log(input.name, "binaries", binaries)
  const versions = new Set(Object.values(binaries))
  if (versions.size > 1) throw new Error(`Binary package versions do not match for ${input.name}`)
  const version = versions.values().next().value
  if (!version) throw new Error(`No binary packages found for ${input.name}`)
  // A wrapper-only release republishes codo-ai alone, at a version above the platform packages, because those
  // binaries did not change and are already published. That was his call for 3.1.1: the 3.1.0 wrapper shipped
  // without a README, so its npm page was blank. Nothing else may take this path, and the platform packages
  // keep their own published version in optionalDependencies either way.
  const wrapperOnly = process.env.CODO_WRAPPER_ONLY === "1"
  if (!wrapperOnly && version !== Script.version) throw new Error(`Expected ${Script.version}, got ${version} for ${input.name}`)
  const wrapperVersion = wrapperOnly ? Script.version : version

  // Start from an empty package directory: a leftover placeholder from an earlier build would ship beside the
  // launcher and be picked up by whichever one npm links first.
  await $`rm -rf ${input.root}/${input.name}/bin ${input.root}/${input.name}/postinstall.mjs`
  await $`mkdir -p ${input.root}/${input.name}/bin`
  // The bin is a launcher, not a placeholder: it resolves the installed platform package and runs its binary, so
  // the command works with install scripts disabled. The old shape wrote a shell stub here and relied on
  // postinstall to overwrite it, which on Windows left PowerShell trying to run a shell script as a program.
  await $`cp ./script/launcher.mjs ${input.root}/${input.name}/bin/${input.command}.js`
  await $`chmod 755 ${input.root}/${input.name}/bin/${input.command}.js`
  await Bun.file(`${input.root}/${input.name}/package.json`).write(
    JSON.stringify(
      {
        name: input.name,
        bin: {
          [input.command]: `./bin/${input.command}.js`,
          ...(input.legacyCommand ? { [input.legacyCommand]: `./bin/${input.command}.js` } : {}),
        },
        ...(input.command !== input.binary ? { opencodeSourceBinary: input.binary } : {}),
        // No postinstall: the launcher resolves the platform package itself, so an install that skips scripts is
        // a working install rather than a broken one.

        version: wrapperVersion,
        // npm shows this line in search results and on the package page. Without it npm falls back to the first
        // line of the README, which for ours is an HTML tag, so the listing read '<div align="center">'.
        description: pkg.description,
        keywords: pkg.keywords,
        license: pkg.license,
        repository: { type: "git", url: "git+https://github.com/Mosalah4351/COdo.git" },
        os: ["darwin", "linux", "win32"],
        cpu: ["arm64", "x64"],
        optionalDependencies: binaries,
      },
      null,
      2,
    ),
  )

  // npm fills the package page from a README in the tarball, and bun pm pack only picks one up from the package
  // directory, so copy the repository's own README next to the wrapper's package.json before packing it.
  const readme = path.resolve(dir, "../../README.md")
  if (existsSync(readme)) await $`cp ${readme} ${input.root}/${input.name}/README.md`

  if (!wrapperOnly) {
    await Promise.all(Object.keys(binaries).map((name) => pack(`${input.root}/${name.replace("codo-", "")}`)))
  }
  await pack(`${input.root}/${input.name}`)
  if (wrapperOnly) return
  await Promise.all(
    Object.keys(binaries)
      .map((name) => name.slice(input.packagePrefix.length))
      .filter(input.archive)
      .map((target) =>
        archive(
          path.join(input.root, `${input.packagePrefix.replace("codo-", "")}${target}`, "bin"),
          target,
          input.binary,
        ),
      ),
  )
}

async function pack(directory: string) {
  if (process.platform !== "win32") await $`chmod -R 755 .`.cwd(directory)
  await $`bun pm pack --destination ${npmDir}`.cwd(directory)
}

async function archive(bin: string, target: string, binary: string) {
  const executable = `${binary}${target.startsWith("windows-") ? ".exe" : ""}`
  const source = path.join(bin, executable)
  if (!(await Bun.file(source).exists()) || !Bun.file(source).size) throw new Error(`Missing binary: ${source}`)
  // GitHub artifact downloads lose execute bits. Fixed timestamps make retries reproducible.
  await chmod(source, 0o755)
  await utimes(source, new Date("1980-01-01T00:00:00Z"), new Date("1980-01-01T00:00:00Z"))
  const extension = target.startsWith("linux-") ? "tar.gz" : "zip"
  const output = path.join(archiveDir, `${binary}-${target}.${extension}`)
  await rm(output, { force: true })
  if (extension === "tar.gz") {
    await $`tar --mtime=@0 --owner=0 --group=0 --numeric-owner -czf ${output} -C ${bin} ${executable}`
  }
  if (extension === "zip") await $`zip -X -q ${output} ${executable}`.cwd(bin)
  return output
}
