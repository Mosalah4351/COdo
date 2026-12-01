import { Dialog, DialogBody, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { For, Show } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { goalLabel, judgeLabel, judgeStatusClass, useCodoState, VERDICT_CLASS } from "./codo-dock"

// COdo verdict history: the session's goal and smart-judge state plus every judge round in one
// dialog, opened from the dock's history button. The dock stays a one-line summary; this view is
// where the full reasoning of each round is readable. Content texts carry dir="auto" so Arabic
// reasons and objectives shape correctly inside either UI direction.
export function DialogCodoHistory(props: { sessionID?: string; directory?: string }) {
  const language = useLanguage()
  const t = (key: string) => language.t(key as Parameters<typeof language.t>[0])
  const { goal, judge } = useCodoState(
    () => props.sessionID,
    () => props.directory,
  )

  return (
    <Dialog size="large" fit>
      <DialogHeader>
        <DialogTitleGroup title={t("codo.history.title")} />
      </DialogHeader>
      <DialogBody class="flex max-h-[60vh] min-w-0 flex-col gap-4 overflow-y-auto pb-3">
        <Show when={goal()}>
          {(g) => (
            <section class="flex min-w-0 flex-col gap-1">
              <span class="text-[11px] font-medium uppercase tracking-wide text-v2-text-text-faint">
                {t("codo.history.section.goal")}
              </span>
              <div class="flex min-w-0 items-baseline gap-2 text-[13px]">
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
                <span class="shrink-0 text-v2-text-text-faint">
                  {g().rounds}/{g().maxRounds}
                </span>
              </div>
              <span dir="auto" class="whitespace-pre-wrap break-words text-[13px] text-v2-text-text-base">
                {g().objective}
              </span>
              <Show when={g().reason}>
                <span dir="auto" class="whitespace-pre-wrap break-words text-[12px] text-v2-text-text-muted">
                  {g().reason}
                </span>
              </Show>
            </section>
          )}
        </Show>
        <Show when={judge()}>
          {(j) => (
            <section class="flex min-w-0 flex-col gap-1">
              <span class="text-[11px] font-medium uppercase tracking-wide text-v2-text-text-faint">
                {t("codo.history.section.judge")}
              </span>
              <div class="flex min-w-0 items-baseline gap-2 text-[13px]">
                <span class={`shrink-0 font-medium ${judgeStatusClass(j())}`}>{judgeLabel(t, j())}</span>
                <span class="shrink-0 text-v2-text-text-faint">
                  {j().attempt}/{j().maxAttempts}
                </span>
              </div>
              <span dir="auto" class="whitespace-pre-wrap break-words text-[13px] text-v2-text-text-base">
                {j().condition}
              </span>
            </section>
          )}
        </Show>
        <Show when={judge()}>
          {(j) => (
            <section class="flex min-w-0 flex-col gap-2">
              <span class="text-[11px] font-medium uppercase tracking-wide text-v2-text-text-faint">
                {t("codo.history.section.rounds")}
              </span>
              <For each={j().rounds ?? []}>
                {(round) => (
                  <div class="flex min-w-0 flex-col gap-0.5 rounded-[6px] border border-v2-border-border-base px-2.5 py-2">
                    <span class="text-[12px]">
                      <span class={`font-medium ${VERDICT_CLASS[round.verdict]}`}>
                        {t(`codo.dock.round.${round.verdict}`)}
                      </span>
                      <span class="text-v2-text-text-faint">
                        {" · "}
                        {t("codo.history.attempt")?.replace("{{n}}", `${round.attempt}`)}
                      </span>
                    </span>
                    <span
                      dir="auto"
                      class="whitespace-pre-wrap break-words text-[12px] text-v2-text-text-muted"
                    >
                      {round.reason}
                    </span>
                  </div>
                )}
              </For>
              <Show when={(j().rounds ?? []).length === 0}>
                <span class="text-[12px] text-v2-text-text-muted">
                  {j().reason ?? t("codo.history.empty")}
                </span>
              </Show>
            </section>
          )}
        </Show>
      </DialogBody>
    </Dialog>
  )
}
