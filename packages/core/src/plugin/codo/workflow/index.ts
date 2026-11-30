/**
 * Workflow — Public API exports for the GSD workflow system.
 */

import { join } from "path"

export * from "./types.js"
export * as StateParser from "./state-parser.js"
export * as StateQuery from "./state-query.js"
export * as StateMachine from "./state-machine.js"
export * as ContextBudget from "./context-budget.js"
export * as ContextInjector from "./context-injector.js"
export * as PromptBuilder from "./prompt-builder.js"
export * as Verification from "./verification.js"
export * as Rework from "./rework.js"
export * as Doctor from "./doctor.js"

/** Path to the templates directory */
export const templatesDir = join(__dirname, "templates")

/** Path to the prompts directory */
export const promptsDir = join(__dirname, "prompts")

/** List all available template names */
export const templateNames = [
  "roadmap",
  "plan",
  "task-plan",
  "summary",
  "task-summary",
  "context",
  "state",
  "requirements",
  "decisions",
  "knowledge",
  "uat",
] as const

/** List all available prompt names */
export const promptNames = [
  "system",
  "execute-task",
  "plan-milestone",
  "plan-slice",
  "complete-slice",
  "complete-milestone",
  "verify",
] as const