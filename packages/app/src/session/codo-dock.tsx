import { Goal } from "@opencode/schema/goal"
import { SmartJudge } from "@opencode/schema/smart-judge"
import { IconButton } from "@opencode/ui/icon-button"
import { Icon } from "@opencode/ui/icon"
import { useDialog } from "@opencode/ui/context/dialog"
import { createEffect, createSignal, For, on, onCleanup, Show, type Accessor } from "solid-js"
import { useServer } from "@/runtime/server/current"
import { useLanguage } from "@/runtime/i18n/language"

// COdo dock: the goal and smart-judge state of a session, ported from the TUI dock
// (packages/tui/src/feature-plugins/codo/dock.tsx). Fetches through each plugin's RPC and
// keeps current from its `changed` events; a change during a fetch is newer, so each takes a turn.
export function useCodoState(sessionID: Accessor<string | undefined>, directory: Accessor<string | undefined>) {
  const server = useServer()
  const [goal, setGoal] = createSignal<Goal.State>()
  const [judge, setJudge] = createSignal<SmartJudge.State>()
  const turn = { value: 0 }

  const load = (id: string) => {
    const current = ++turn.value
    const api = server.ctx.sdk.api
    const options = directory() ? { location: { directory: directory()! } } : undefined
    // A server without the plugins answers with an error, and the session shows neither.
    void api
      .rpc(Goal.Definition)
      .get({ sessionID: id }, options)
      .then(
        (next) => {
          if (current === turn.value && sessionID() === id) setGoal(next ?? undefined)
        },
        () => undefined,
      )
    void api
      .rpc(SmartJudge.Definition)
      .get({ sessionID: id }, options)
      .then(
        (next) => {
          if (current === turn.value && sessionID() === id) setJudge(next ?? undefined)
        },
        () => undefined,
      )
  }

  onCleanup(
    server.ctx.sdk.api.rpc(Goal.Definition).events.on("changed", (event) => {
      if (event.data.sessionID !== sessionID()) return
      turn.value++
      setGoal(event.data.goal ?? undefined)
    }),
  )
  onCleanup(
    server.ctx.sdk.api.rpc(SmartJudge.Definition).events.on("changed", (event) => {
      if (event.data.sessionID !== sessionID()) return
      turn.value++
      setJudge(event.data.state ?? undefined)
    }),
  )
  createEffect(
    on(sessionID, (id) => {
      setGoal(undefined)
      setJudge(undefined)
      if (id) load(id)
    }),
  )

  return { goal, judge }
}

export function goalLabel(t: (key: string) => string | undefined, goal: Goal.State) {
  if (goal.status === "complete") return t("codo.dock.goal.met")
  if (goal.status === "paused") return t("codo.dock.goal.paused")
  return t("codo.dock.goal.active")
}

export function judgeLabel(t: (key: string) => string | undefined, judge: SmartJudge.State) {
  if (judge.status === "met") return t("codo.dock.judge.met")
  if (judge.status === "impossible") return t("codo.dock.judge.impossible")
  if (judge.status === "released") return t("codo.dock.judge.released")
  return judge.attempt > 0
    ? t("codo.dock.judge.progress")?.replace("{{attempt}}", `${judge.attempt}`).replace("{{max}}", `${judge.maxAttempts}`)
    : t("codo.dock.judge.armed")
}

export const VERDICT_CLASS: Record<SmartJudge.Round["verdict"], string> = {
  met: "text-v2-state-fg-success",
  unmet: "text-v2-state-fg-warning",
  impossible: "text-v2-state-fg-danger",
  released: "text-v2-text-text-muted",
}

export function judgeStatusClass(judge: SmartJudge.State) {
  if (judge.status === "met") return "text-v2-state-fg-success"
  if (judge.status === "impossible") return "text-v2-state-fg-danger"
  if (judge.status === "released") return "text-v2-text-text-muted"
  return "text-v2-state-fg-warning"
}

export function CodoDock(props: { sessionID: Accessor<string | undefined>; directory: Accessor<string | undefined> }) {
  const language = useLanguage()
  const t = (key: string) => language.t(key as Parameters<typeof language.t>[0])
  const { goal, judge } = useCodoState(props.sessionID, props.directory)
  const [expanded, setExpanded] = createSignal(false)
  const dialog = useDialog()

  // The full verdict history lives in its own dialog; the dock stays a summary.
  const openHistory = () => {
    const sessionID = props.sessionID()
    if (!sessionID) return
    void import("@/session/codo-history-dialog").then((x) => {
      dialog.show(() => <x.DialogCodoHistory sessionID={sessionID} directory={props.directory()} />)
    })
  }

  return (
    <Show when={goal() || judge()}>
      <div
        data-component="codo-dock"
        class="flex shrink-0 flex-col gap-0.5 border-t border-v2-border-border-base bg-v2-background-bg-base px-3 py-1.5 text-[12px] leading-5"
      >
        <Show when={goal()}>
          {(g) => (
            <div class="flex min-w-0 items-baseline gap-2">
              <span
                class="shrink-0 font-medium"
                classList={{
                  "text-v2-state-fg-success": g().status === "complete",
                  "text-v2-state-fg-warning": g().status === "paused",
                  "text-v2-text-text-muted": g().status === "active",
                }}
              >
                {goalLabel(t, g())}
              </span>
              <span class="truncate text-v2-text-text-base">{g().objective}</span>
              <Show when={g().status === "active" && g().rounds > 0}>
                <span class="shrink-0 text-v2-text-text-faint">
                  {g().rounds}/{g().maxRounds}
                </span>
              </Show>
            </div>
          )}
        </Show>
        <Show when={judge()}>
          {(j) => (
            <div class="flex min-w-0 flex-col">
              <div class="flex min-w-0 items-center gap-1">
                <button
                  type="button"
                  class="flex min-w-0 flex-1 items-center gap-1.5 rounded-[4px] text-start hover:bg-v2-overlay-simple-overlay-hover"
                  aria-expanded={expanded()}
                  aria-label={t("codo.dock.details")}
                  onClick={() => setExpanded((v) => !v)}
                >
                  <Icon
                    name="chevron-down"
                    class="size-3.5 shrink-0 text-v2-icon-icon-muted transition-transform duration-150"
                    classList={{ "-rotate-90": !expanded() }}
                  />
                  <span class={`shrink-0 font-medium ${judgeStatusClass(j())}`}>{judgeLabel(t, j())}</span>
                  <span class="truncate text-v2-text-text-muted">{j().condition}</span>
                </button>
                <IconButton
                  size="small"
                  variant="ghost-muted"
                  icon={<Icon name="outline-list-changelog" size="small" />}
                  aria-label={t("codo.history.open")}
                  onClick={openHistory}
                />
              </div>
              <Show when={expanded()}>
                <div class="flex flex-col gap-1 pb-1 ps-5 pt-0.5">
                  <For each={j().rounds ?? []}>
                    {(round) => (
                      <div class="flex min-w-0 flex-col">
                        <span class={`shrink-0 font-medium ${VERDICT_CLASS[round.verdict]}`}>
                          {t(`codo.dock.round.${round.verdict}`)} · {round.attempt}
                        </span>
                        <span class="whitespace-pre-wrap break-words text-v2-text-text-muted">{round.reason}</span>
                      </div>
                    )}
                  </For>
                  <Show when={(j().rounds ?? []).length === 0 && j().reason}>
                    <span class="whitespace-pre-wrap break-words text-v2-text-text-muted">{j().reason}</span>
                  </Show>
                </div>
              </Show>
            </div>
          )}
        </Show>
      </div>
    </Show>
  )
}
