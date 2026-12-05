// Bundled COdo prompt texts. Static imports so the compiled binary embeds them.
import t0 from "./business.txt"
import t1 from "./compose.txt"
import t2 from "./gsd-advisor-researcher.txt"
import t3 from "./gsd-ai-researcher.txt"
import t4 from "./gsd-assumptions-analyzer.txt"
import t5 from "./gsd-code-fixer.txt"
import t6 from "./gsd-code-reviewer.txt"
import t7 from "./gsd-codebase-mapper.txt"
import t8 from "./gsd-debug-session-manager.txt"
import t9 from "./gsd-debugger.txt"
import t10 from "./gsd-doc-classifier.txt"
import t11 from "./gsd-doc-synthesizer.txt"
import t12 from "./gsd-doc-verifier.txt"
import t13 from "./gsd-doc-writer.txt"
import t14 from "./gsd-domain-researcher.txt"
import t15 from "./gsd-eval-auditor.txt"
import t16 from "./gsd-eval-planner.txt"
import t17 from "./gsd-executor.txt"
import t18 from "./gsd-framework-selector.txt"
import t19 from "./gsd-integration-checker.txt"
import t20 from "./gsd-intel-updater.txt"
import t21 from "./gsd-nyquist-auditor.txt"
import t22 from "./gsd-pattern-mapper.txt"
import t23 from "./gsd-phase-researcher.txt"
import t24 from "./gsd-plan-checker.txt"
import t25 from "./gsd-planner.txt"
import t26 from "./gsd-project-researcher.txt"
import t27 from "./gsd-research-synthesizer.txt"
import t28 from "./gsd-roadmapper.txt"
import t29 from "./gsd-security-auditor.txt"
import t30 from "./gsd-ui-auditor.txt"
import t31 from "./gsd-ui-checker.txt"
import t32 from "./gsd-ui-researcher.txt"
import t33 from "./gsd-user-profiler.txt"
import t34 from "./gsd-verifier.txt"
import t35 from "./scrape.txt"
import t36 from "./scrape-topic.txt"
import t37 from "./sec-appsec.txt"
import t38 from "./sec-architect.txt"
import t39 from "./sec-devsecops.txt"
declare const OPENCODE_CHANNEL: string | undefined

import t40 from "./sec-pentest.txt"
import t41 from "./sec-qa.txt"
import t42 from "./sec-secops.txt"
import t43 from "./sec-test.txt"
import t44 from "./sec_finding-tool.txt"
import t45 from "./sec_probe-tool.txt"
import t46 from "./sensei.txt"
import t47 from "./workflow-tool.txt"

export const AGENT_TEXTS: Record<string, string> = {
  "business": t0,
  "compose": t1,
  "gsd-advisor-researcher": t2,
  "gsd-ai-researcher": t3,
  "gsd-assumptions-analyzer": t4,
  "gsd-code-fixer": t5,
  "gsd-code-reviewer": t6,
  "gsd-codebase-mapper": t7,
  "gsd-debug-session-manager": t8,
  "gsd-debugger": t9,
  "gsd-doc-classifier": t10,
  "gsd-doc-synthesizer": t11,
  "gsd-doc-verifier": t12,
  "gsd-doc-writer": t13,
  "gsd-domain-researcher": t14,
  "gsd-eval-auditor": t15,
  "gsd-eval-planner": t16,
  "gsd-executor": t17,
  "gsd-framework-selector": t18,
  "gsd-integration-checker": t19,
  "gsd-intel-updater": t20,
  "gsd-nyquist-auditor": t21,
  "gsd-pattern-mapper": t22,
  "gsd-phase-researcher": t23,
  "gsd-plan-checker": t24,
  "gsd-planner": t25,
  "gsd-project-researcher": t26,
  "gsd-research-synthesizer": t27,
  "gsd-roadmapper": t28,
  "gsd-security-auditor": t29,
  "gsd-ui-auditor": t30,
  "gsd-ui-checker": t31,
  "gsd-ui-researcher": t32,
  "gsd-user-profiler": t33,
  "gsd-verifier": t34,
  "scrape": t35,
  "scrape-topic": t36,
  "sec-appsec": t37,
  "sec-architect": t38,
  "sec-devsecops": t39,
  // Active-probe texts are not part of release builds (see plugin/codo/sec.ts and
  // plugin/codo/security-tools.ts). The inline condition lets the bundle drop them.
  ...((typeof OPENCODE_CHANNEL === "undefined" ? process.env.OPENCODE_CHANNEL !== "prod" : OPENCODE_CHANNEL !== "prod") ? { "sec-pentest": t40 } : {}),
  "sec-qa": t41,
  "sec-secops": t42,
  "sec-test": t43,
  "sec_finding-tool": t44,
  ...((typeof OPENCODE_CHANNEL === "undefined" ? process.env.OPENCODE_CHANNEL !== "prod" : OPENCODE_CHANNEL !== "prod") ? { "sec_probe-tool": t45 } : {}),
  "sensei": t46,
  "workflow-tool": t47,
}
