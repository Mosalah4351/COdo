import type { Permission as P } from "@opencode/schema/permission"

// COdo wrote permissions as { tool: "allow" | { pattern: effect } } with later keys winning.
// The engine uses the same last-match-wins rule over a flat rule list, so key order carries over.
const actions: Record<string, string> = { bash: "shell", task: "subagent" }

export const Permission = {
  fromConfig(config: Record<string, string | Record<string, string>>): P.Ruleset {
    const rules: { action: string; resource: string; effect: "allow" | "deny" | "ask" }[] = []
    for (const [key, value] of Object.entries(config)) {
      const action = actions[key] ?? key
      if (typeof value === "string") rules.push({ action, resource: "*", effect: value as "allow" })
      else for (const [resource, effect] of Object.entries(value)) rules.push({ action, resource, effect: effect as "allow" })
    }
    return rules
  },
}
