import type { Plugin } from "@opencode/plugin/tui"
import { SmartJudge } from "@opencode/schema/smart-judge"
import { createEffect, createSignal, on, onCleanup, type Accessor } from "solid-js"
import { showGoalResult } from "../../component/confetti"

/** The smart-judge condition of a Session from the plugin's RPC, kept current from its `changed` events. */
export function createSmartJudge(context: Plugin.Context, sessionID: Accessor<string | undefined>) {
  const [state, setState] = createSignal<SmartJudge.State>()
  const rpc = context.client.rpc(SmartJudge.Definition)
  const turn = { value: 0 }
  const load = (id: string) => {
    const current = ++turn.value
    const directory = context.data.session.get(id)?.location.directory
    void rpc.get({ sessionID: id }, directory ? { location: { directory } } : undefined).then(
      (next) => {
        if (current === turn.value && sessionID() === id) setState(next ?? undefined)
      },
      () => undefined,
    )
  }
  onCleanup(
    rpc.events.on("changed", (event) => {
      if (event.data.sessionID !== sessionID()) return
      turn.value++
      const previous = state()
      const next = event.data.state ?? undefined
      setState(next)
      if (next && previous?.id === next.id && previous.status === "active" && next.status !== "active") {
        if (next.status === "met") showGoalResult("met")
        else if (next.status === "impossible") showGoalResult("unmet")
        else showGoalResult("error")
      }
    }),
  )
  onCleanup(
    context.data.on("server.connected", () => {
      const id = sessionID()
      if (id) load(id)
    }),
  )
  createEffect(
    on(sessionID, (id) => {
      setState(undefined)
      if (id) load(id)
    }),
  )
  return state
}

export function judgeLabel(state: SmartJudge.State) {
  if (state.status === "met") return "judge met"
  if (state.status === "impossible") return "judge: impossible"
  if (state.status === "released") return "judge released"
  return state.attempt > 0 ? `judging (${state.attempt}/${state.maxAttempts})` : "judge armed"
}
