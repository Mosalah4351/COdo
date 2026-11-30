import { createSignal } from "solid-js"
import { readFileSync, mkdirSync, writeFileSync } from "fs"
import os from "os"
import path from "path"

// COdo's own home-screen tips: a static list, picked at random. Each one names a feature that exists in this build.
export const CODO_TIPS: string[] = [
  "ctrl+p opens the command drawer: every command lives there",
  "tab or shift+tab switches between agents",
  "/workflow picks your development workflow: GSD, Spec Kit, GStack or Vibe Mode",
  "/goal sets a target for the session; the DOCK shows its progress",
  "/smart-judge \"condition\" keeps going until a separate judge says the condition is met",
  "Put your own agents and skills in .COdo/agents and .COdo/skills",
  "Ask the Sensei subagent to review a plan before you build it",
  "Compose is the agent for spec-driven work with the built-in compose skills",
  "Business builds real files for you: spreadsheets, documents, slides and PDFs",
  "Scrape plans a web extraction, runs topic subagents in parallel and delivers Excel",
  "Sec-Test dispatches security audit personas and a QA persona for tests and coverage",
  "The DOCK under the transcript shows your goal, changes and tools at a glance",
  "/sessions lists your sessions so you can resume one",
  "/new starts a fresh session, /clear clears the current one",
  "/models switches the model you are talking to",
  "/mcps shows your MCP servers",
  "/open switches to another project",
  "Drop a SKILL.md in your project to teach COdo a repeatable task",
  "The session tab strip at the top keeps several conversations one key away",
  "Type in Arabic or Hebrew: COdo shapes and orders the text correctly in the prompt box",
  "Set CODO_RTL=off if right-to-left shaping looks wrong in your terminal",
  "Skip-permissions and Never-ask show their state under the prompt",
]

const file = path.join(os.homedir(), ".codo", "tui.json")
const read = (): { tips?: boolean } => {
  try {
    return JSON.parse(readFileSync(file, "utf8"))
  } catch {
    return {}
  }
}
const [on, setOn] = createSignal(read().tips !== false)
export const tipsEnabled = on
export function toggleTips() {
  const next = !on()
  setOn(next)
  try {
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify({ ...read(), tips: next }, null, 2))
  } catch {}
  return next
}
