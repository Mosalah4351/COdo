// Installers behind the /workflow-set command. Ported from the TUI's workflow picker (packages/tui/src/workflow) so the
// web and desktop apps, whose server owns the project directory, can run the same install.
import { exec } from "child_process"
import { promisify } from "util"
import { homedir } from "os"
import { join } from "path"
import { existsSync } from "fs"
import { mkdtemp, rm, readdir, copyFile, mkdir, cp, readFile, writeFile } from "fs/promises"
import { tmpdir } from "os"

const execAsync = promisify(exec)

async function hasGsdSkills(dir: string): Promise<boolean> {
  if (!existsSync(dir)) return false
  const entries = await readdir(dir).catch(() => [])
  return entries.some(e => e.startsWith("gsd"))
}

async function copySkillsFrom(source: string, target: string) {
  await mkdir(target, { recursive: true })
  const entries = await readdir(source)
  for (const entry of entries) {
    const skillMd = join(source, entry, "SKILL.md")
    if (!existsSync(skillMd)) continue
    const destDir = join(target, entry)
    await mkdir(destDir, { recursive: true })
    await copyFile(skillMd, join(destDir, "SKILL.md"))
  }
}

const GSD_CORE_DIRS = ["bin", "templates", "references", "commands", "contexts", "workflows"]
const GSD_CORE_ROOT_FILES = [".gsd-runtime", "VERSION"]
// Scripts live at .agents/scripts/ (parent of gsd-core/), matching the global
// layout where .claude/scripts/ sits beside .claude/gsd-core/. The compiled
// bin/lib/*.cjs files use require('../../../scripts/...') which resolves here.
const GSD_SCRIPTS_DIR = "scripts"

async function copyGsdCore(source: string, projectDir: string): Promise<boolean> {
  const dest = join(projectDir, ".agents", "gsd-core")
  const binExists = existsSync(join(dest, "bin", "gsd-tools.cjs"))
  const scriptsOk = existsSync(join(projectDir, ".agents", "scripts", "fix-slash-commands.cjs"))
  if (binExists && scriptsOk) return false
  const gsdCore = join(source, "gsd-core")
  const root = existsSync(gsdCore) ? gsdCore : source
  await mkdir(dest, { recursive: true })
  for (const dir of GSD_CORE_DIRS) {
    // Check root first (gsd-core/ subdir), then source root (e.g. scripts/ is at repo root)
    const src = existsSync(join(root, dir)) ? join(root, dir) : join(source, dir)
    if (existsSync(src)) {
      await rm(join(dest, dir), { recursive: true, force: true })
      await cp(src, join(dest, dir), { recursive: true })
    }
  }
  // Copy root files (.gsd-runtime, VERSION)
  for (const file of GSD_CORE_ROOT_FILES) {
    const src = join(root, file)
    if (existsSync(src)) {
      await copyFile(src, join(dest, file))
    }
  }
  // Write .gsd-runtime as "opencode" (overwriting whatever was copied)
  await writeFile(join(dest, ".gsd-runtime"), "opencode", "utf-8")
  // Scripts live at .agents/scripts/ (parent of gsd-core/), matching global layout
  const agentsScripts = join(projectDir, ".agents", "scripts")
  const srcScripts = existsSync(join(root, GSD_SCRIPTS_DIR)) ? join(root, GSD_SCRIPTS_DIR) : join(source, GSD_SCRIPTS_DIR)
  if (existsSync(srcScripts)) {
    await rm(agentsScripts, { recursive: true, force: true })
    await cp(srcScripts, agentsScripts, { recursive: true })
  }
  return true
}

function hasGsdCore(projectDir?: string): boolean {
  // Check project-local first
  if (projectDir) {
    const localPath = join(projectDir, ".agents", "gsd-core", "bin", "gsd-tools.cjs")
    if (existsSync(localPath)) return true
  }
  // Fall back to global codo path
  return existsSync(join(homedir(), ".config", "codo", "gsd", "bin", "gsd-tools.cjs"))
}

export async function initGsd(scope: "local" | "global", projectDir: string) {
  const localDir = join(projectDir, ".agents", "skills")
  const globalDir = join(homedir(), ".agents", "skills")
  const targetDir = scope === "local" ? localDir : globalDir

  const skillsExist = await hasGsdSkills(targetDir)
  const coreExist = hasGsdCore(projectDir)

  if (skillsExist && coreExist) {
    return { installed: false, path: targetDir, coreInstalled: false }
  }

  const tempDir = await mkdtemp(join(tmpdir(), "gsd-install-"))
  try {
    let packageRoot: string | null = null
    try {
      await execAsync(`npm pack @opengsd/gsd-core@latest --pack-destination "${tempDir}"`)
      const tarballs = (await readdir(tempDir)).filter(f => f.endsWith(".tgz"))
      if (!tarballs[0]) throw new Error("No tarball downloaded")
      await execAsync(`tar -xzf "${join(tempDir, tarballs[0])}" -C "${tempDir}"`)
      packageRoot = join(tempDir, "package")
    } catch { /* fall through to git clone */ }

    if (!packageRoot || !existsSync(join(packageRoot, "skills"))) {
      const repoDir = join(tempDir, "repo")
      await execAsync(
        `git clone --single-branch --depth 1 https://github.com/open-gsd/gsd-core.git "${repoDir}"`
      )
      packageRoot = repoDir
    }

    if (!skillsExist) {
      const skillsSrc = join(packageRoot, "skills")
      if (existsSync(skillsSrc)) {
        await copySkillsFrom(skillsSrc, targetDir)
      }
    }
    const coreInstalled = !coreExist && await copyGsdCore(packageRoot, projectDir)
    if (coreInstalled) {
      await patchGsdForLocal(projectDir)
    }
    return { installed: !skillsExist, path: targetDir, coreInstalled }
  } finally {
    await rm(tempDir, { recursive: true, force: true })
  }
}

async function patchGsdForLocal(projectDir: string): Promise<void> {
  // Pass A: Patch SKILL.md execution_context paths
  const skillsDir = join(projectDir, ".agents", "skills")
  if (existsSync(skillsDir)) {
    const skillEntries = await readdir(skillsDir).catch(() => [])
    for (const entry of skillEntries) {
      if (!entry.startsWith("gsd")) continue
      const skillMd = join(skillsDir, entry, "SKILL.md")
      if (!existsSync(skillMd)) continue
      let content = await readFile(skillMd, "utf-8")
      let changed = false
      // Replace @~/.claude/gsd-core/ → @.agents/gsd-core/
      if (content.includes("@~/.claude/gsd-core/")) {
        content = content.replaceAll("@~/.claude/gsd-core/", "@.agents/gsd-core/")
        changed = true
      }
      // Replace @~/.codex/get-shit-done/ → @.agents/gsd-core/
      if (content.includes("@~/.codex/get-shit-done/")) {
        content = content.replaceAll("@~/.codex/get-shit-done/", "@.agents/gsd-core/")
        changed = true
      }
      if (changed) await writeFile(skillMd, content, "utf-8")
    }
  }

  // Pass B: Patch workflow bootstrap blocks (bash → PowerShell-compatible)
  const workflowsDir = join(projectDir, ".agents", "gsd-core", "workflows")
  if (!existsSync(workflowsDir)) return
  const workflowFiles = (await readdir(workflowsDir, { recursive: true }).catch(() => [])).filter(f => f.endsWith(".md"))
  const psBootstrap = `\`\`\`powershell
$GSD_TOOLS = ".agents\\gsd-core\\bin\\gsd-tools.cjs"
if (-not (Test-Path $GSD_TOOLS)) { $GSD_TOOLS = "$env:USERPROFILE\\.claude\\gsd-core\\bin\\gsd-tools.cjs" }
if (-not (Test-Path $GSD_TOOLS)) { $GSD_TOOLS = "$env:USERPROFILE\\.codex\\get-shit-done\\bin\\gsd-tools.cjs" }
if (-not (Test-Path $GSD_TOOLS)) { Write-Output '{"error":"gsd-tools not found"}'; exit 1 }
$INIT = node $GSD_TOOLS query init.new-project
if ($INIT -match "^@file:(.*)") { $INIT = Get-Content $Matches[1] -Raw }
$AGENT_SKILLS_RESEARCHER = node $GSD_TOOLS query agent-skills gsd-project-researcher
$AGENT_SKILLS_SYNTHESIZER = node $GSD_TOOLS query agent-skills gsd-research-synthesizer
$AGENT_SKILLS_ROADMAPPER = node $GSD_TOOLS query agent-skills gsd-roadmapper
\`\`\``

  for (const file of workflowFiles) {
    const filePath = join(workflowsDir, file)
    let content = await readFile(filePath, "utf-8")
    if (!content.includes("GSD_SHIM_NAME")) continue
    // Replace the bash block: from ```bash to the closing ``` after GSD_SHIM_NAME
    const bashStart = content.indexOf("```bash")
    if (bashStart === -1) continue
    // Find the closing ``` after the bash block
    let bashEnd = -1
    for (let i = bashStart + 7; i < content.length - 2; i++) {
      if (content[i] === "`" && content[i + 1] === "`" && content[i + 2] === "`") {
        bashEnd = i
        break
      }
    }
    if (bashEnd === -1) continue
    content = content.slice(0, bashStart) + psBootstrap + content.slice(bashEnd + 3)
    await writeFile(filePath, content, "utf-8")
  }
}


export async function initGStack() {
  const gstackPath = join(homedir(), ".codo", "skills", "gstack")
  const clone = `git clone --single-branch --depth 1 https://github.com/garrytan/gstack.git "${gstackPath}"`
  if (existsSync(gstackPath)) {
    try {
      await execAsync(`cd "${gstackPath}" && git pull`)
    } catch {
      await rm(gstackPath, { recursive: true, force: true })
      await execAsync(clone)
    }
  } else {
    await execAsync(clone)
  }
}

export async function initSpecKit(projectDir: string) {
  try {
    await execAsync("specify --version")
  } catch {
    throw new Error(
      "Specify CLI not installed. Run: uv tool install specify-cli --from git+https://github.com/github/spec-kit.git",
    )
  }
  await execAsync("specify init --here --integration opencode --ignore-agent-tools --force", { cwd: projectDir })
}

export type WorkflowChoice = "gsd" | "speckit" | "gstack" | "vibe"
export type WorkflowScope = "local" | "global"

export type SavedWorkflow = { workflow: WorkflowChoice; scope?: WorkflowScope }

function workflowFile() {
  return join(homedir(), ".codo", "workflow.json")
}

// The picker's choice is durable and global: it applies to this and later sessions, on every surface.
export async function saveWorkflow(workflow: WorkflowChoice, scope?: WorkflowScope) {
  const file = workflowFile()
  await mkdir(join(homedir(), ".codo"), { recursive: true })
  const saved: SavedWorkflow = scope ? { workflow, scope } : { workflow }
  await writeFile(file, JSON.stringify(saved, null, 2))
}

export async function readWorkflow(): Promise<SavedWorkflow | undefined> {
  try {
    const parsed = JSON.parse(await readFile(workflowFile(), "utf8")) as SavedWorkflow
    if (!parsed || typeof parsed.workflow !== "string") return undefined
    if (!["gsd", "speckit", "gstack", "vibe"].includes(parsed.workflow)) return undefined
    const scope = parsed.scope === "global" || parsed.scope === "local" ? parsed.scope : undefined
    return { workflow: parsed.workflow, scope }
  } catch {
    return undefined
  }
}
