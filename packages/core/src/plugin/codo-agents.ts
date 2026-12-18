export * as CodoAgentsPlugin from "./codo-agents.js"

import { define } from "@opencode/plugin/effect/plugin"
import { Effect } from "effect"
import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"
import { Agent } from "../agent.js"
import { AGENT_TEXTS } from "../../codo-agents/index"
import { SEC_AGENTS } from "./codo/sec.js"
import { SCRAPE_AGENTS } from "./codo/scrape-topic.js"
import { GSD_AGENTS } from "./codo/gsd.js"
import { Permission } from "./codo/permission-shim.js"

// A compiled binary has no codo-agents folder beside it, so its prompt texts come from the bundled map that
// index.ts builds out of static imports. The filesystem read stays as a fallback for the source tree, where a
// prompt can be added before the map is regenerated; without the bundled map first, a published install failed
// this plugin with ENOENT on /codo-agents/compose.txt and the plugins panel showed codo.agents as failed.
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../codo-agents")
const prompt = (name: string) => AGENT_TEXTS[name.replace(/\.txt$/, "")] ?? fs.readFileSync(path.join(dir, name), "utf8")

// COdo's own agents: four primary orchestrators plus the security and scrape personas they dispatch.
const primaries = [
  {
    id: "compose",
    name: "Compose",
    color: "#a7a3d8",
    description: "Compose mode. Orchestrates workflows with built-in compose skills.",
    file: "compose.txt",
    permission: { question: "allow", skill: "allow", task: "allow" },
  },
  {
    id: "sec-test",
    name: "Sec-Test",
    color: "#e0715a",
    description:
      "Security & testing orchestrator. Dispatches read-only audit personas (architect/appsec/devsecops/secops), the scope-gated pentest persona for authorized validation, and the QA persona for test design and coverage.",
    file: "sec-test.txt",
    permission: { question: "allow", skill: "allow", task: "allow" },
  },
  {
    id: "business",
    name: "Business",
    color: "#c3e88d",
    description:
      "Business deliverables orchestrator. Routes work to the business skills (xlsx, docx, pptx, pdf, deep research, papers, sales, video, arxiv, data-analytics, design, learning courses, python setup, skill authoring) and executes them end to end - real files on disk, verified before handoff.",
    file: "business.txt",
    permission: { question: "allow", skill: "allow", task: "allow" },
  },
  {
    id: "scrape",
    name: "Scrape",
    color: "#4d9e6a",
    description:
      "Web-extraction orchestrator. Plans runs (scrape:brief), dispatches a parallel topic-subagent swarm, climbs the escalation ladder, checkpoints to .codo/scrape/<run-id>/, delivers Excel via business:xlsx-official.",
    file: "scrape.txt",
    permission: { question: "allow", skill: "allow", task: "allow" },
  },
]

export const Plugin = define({
  id: "codo.agents",
  effect: Effect.fn(function* (ctx) {
    yield* ctx.agent.transform((editor) => {
      for (const agent of primaries) {
        editor.update(Agent.ID.make(agent.id), (item) => {
          item.name = Agent.Name.make(agent.name)
          item.description = agent.description
          item.color = agent.color
          item.mode = "primary"
          item.system = prompt(agent.file)
          item.permissions.push(...Permission.fromConfig(agent.permission))
        })
      }
      editor.update(Agent.ID.make("sensei"), (item) => {
        item.name = Agent.Name.make("Sensei")
        item.description = "Senior advisor the orchestrators consult before committing to a plan or when stuck. Read-only."
        item.color = "#bf5fff"
        item.mode = "subagent"
        item.system = prompt("sensei.txt")
        item.permissions.push(...Permission.fromConfig({ edit: "deny", bash: "deny", task: "deny" }))
      })
      // The personas bake their working directory into the prompt; the engine resolves it per session, so the
      // project-relative form (".planning/security/...") is used here.
      for (const agent of [...SEC_AGENTS, ...SCRAPE_AGENTS, ...GSD_AGENTS]) {
        editor.update(Agent.ID.make(agent.name), (item) => {
          item.name = Agent.Name.make(agent.name)
          item.description = agent.description
          item.color = agent.color
          item.mode = "subagent"
          item.system = agent.withPrompt(undefined)
          item.permissions.push(...agent.permission)
        })
      }
    })
  }),
})
