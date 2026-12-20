import type { Model } from "@opencode/schema/model"

/**
 * The models chosen for COdo's roles, as parsed references, shared in-process between the plugin that stores the
 * choice and the code that runs the role. Plugin storage is namespaced per plugin, so the judge cannot read the
 * roles plugin's key itself; this module is the one place both sides agree on.
 */
const roles: { judge?: Model.Ref } = {}

export const setJudgeRole = (ref: Model.Ref | undefined) => {
  roles.judge = ref
}

export const judgeRole = () => roles.judge
