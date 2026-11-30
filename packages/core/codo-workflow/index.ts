// Bundled workflow prompt and template texts, embedded at build time.
import p_complete_milestone from "./prompts-complete-milestone.txt"
import p_complete_slice from "./prompts-complete-slice.txt"
import p_execute_task from "./prompts-execute-task.txt"
import p_plan_milestone from "./prompts-plan-milestone.txt"
import p_plan_slice from "./prompts-plan-slice.txt"
import p_system from "./prompts-system.txt"
import p_verify from "./prompts-verify.txt"
import t_context from "./templates-context.txt"
import t_decisions from "./templates-decisions.txt"
import t_knowledge from "./templates-knowledge.txt"
import t_plan from "./templates-plan.txt"
import t_requirements from "./templates-requirements.txt"
import t_roadmap from "./templates-roadmap.txt"
import t_state from "./templates-state.txt"
import t_summary from "./templates-summary.txt"
import t_task_plan from "./templates-task-plan.txt"
import t_task_summary from "./templates-task-summary.txt"
import t_uat from "./templates-uat.txt"

export const PROMPTS: Record<string, string> = {
  "complete-milestone": p_complete_milestone,
  "complete-slice": p_complete_slice,
  "execute-task": p_execute_task,
  "plan-milestone": p_plan_milestone,
  "plan-slice": p_plan_slice,
  "system": p_system,
  "verify": p_verify,
}

export const TEMPLATES: Record<string, string> = {
  "context": t_context,
  "decisions": t_decisions,
  "knowledge": t_knowledge,
  "plan": t_plan,
  "requirements": t_requirements,
  "roadmap": t_roadmap,
  "state": t_state,
  "summary": t_summary,
  "task-plan": t_task_plan,
  "task-summary": t_task_summary,
  "uat": t_uat,
}

