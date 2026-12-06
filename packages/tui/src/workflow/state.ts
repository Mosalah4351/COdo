import { createSignal } from "solid-js"
import { mkdirSync, readFileSync, watchFile, writeFileSync } from "fs"
import { homedir } from "os"
import { join } from "path"

export type WorkflowChoice = "gsd" | "speckit" | "gstack" | "vibe"
export type WorkflowScope = "local" | "global"
export type ChosenWorkflow = { workflow: WorkflowChoice; scope?: WorkflowScope }

const NAMES: Record<WorkflowChoice, string> = {
  gsd: "GSD",
  speckit: "Spec Kit",
  gstack: "GStack",
  vibe: "Vibe Mode",
}

function workflowFile() {
  return join(homedir(), ".codo", "workflow.json")
}

/** The picker's durable choice, shared with the apps: it applies to this and later sessions. */
export function readWorkflow(): ChosenWorkflow | undefined {
  try {
    const parsed = JSON.parse(readFileSync(workflowFile(), "utf8")) as { workflow?: string; scope?: string }
    const workflow = parsed?.workflow
    if (workflow !== "gsd" && workflow !== "speckit" && workflow !== "gstack" && workflow !== "vibe") return undefined
    const scope = parsed.scope === "global" ? "global" : parsed.scope === "local" ? "local" : undefined
    return { workflow, scope }
  } catch {
    return undefined
  }
}

const [chosen, setChosen] = createSignal<ChosenWorkflow | undefined>(readWorkflow())

/** What this terminal follows, kept in step with the file the picker writes. */
export const workflow = chosen

export function rememberWorkflow(next: ChosenWorkflow) {
  setChosen(next)
  try {
    mkdirSync(join(homedir(), ".codo"), { recursive: true })
    writeFileSync(workflowFile(), JSON.stringify(next, null, 2))
  } catch {}
}

// A pick made in another surface (the desktop or web app, which write the same file) shows up here too.
try {
  watchFile(workflowFile(), { interval: 1000 }, () => setChosen(readWorkflow()))
} catch {}

/** The workflow as the picker names it, with where its skills were installed. */
export function workflowLabel(value: ChosenWorkflow | undefined) {
  if (!value) return undefined
  return value.scope ? `${NAMES[value.workflow]} - ${value.scope}` : NAMES[value.workflow]
}
