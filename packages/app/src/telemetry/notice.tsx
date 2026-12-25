import { useDialog } from "@opencode/ui/context/dialog"
import { Button } from "@opencode/ui/button"
import { showToast } from "@opencode/ui/toast"
import { workflowOptions } from "@/composer/workflow-dialog"
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { Textarea } from "@opencode/ui/textarea"
import { createEffect, createSignal, For, Match, onCleanup, onMount, Show, Switch } from "solid-js"
import { ServerConnection } from "@/runtime/server/registry"
import { useGlobal } from "@/runtime/server/runtime"

/**
 * The web UI's half of anonymous usage and feedback. It asks the same question the terminal asks, reads the same
 * answer, and rides the same install ID and collector: the browser holds none of them, the server does the sending.
 *
 * It lives in the app layout rather than inside a session, so the question is asked on the home screen too. It takes
 * the connection it belongs to and resolves that connection's client, which exists as soon as the server is live.
 */
const ratings = [
  { value: 1, label: "Not good" },
  { value: 2, label: "Could be better" },
  { value: 3, label: "Fine" },
  { value: 4, label: "Good" },
  { value: 5, label: "Excellent" },
]

export function TelemetryNotice(props: { conn: ServerConnection.Any }) {
  const global = useGlobal()
  const dialog = useDialog()
  const [rating, setRating] = createSignal(0)
  const [note, setNote] = createSignal("")
  const [sending, setSending] = createSignal(false)
  const [orchestrator, setOrchestrator] = createSignal<string | undefined>(undefined)
  const [specDriven, setSpecDriven] = createSignal<boolean | undefined>(undefined)
  const [workflow, setWorkflow] = createSignal<string | undefined>(undefined)
  // The agent and model that ran the task being rated. The terminal sends them with feedback, so the collector
  // reads one shape from both surfaces instead of guessing which one a row came from.
  const [who, setWho] = createSignal<{ agent?: string; model?: string }>({})
  let consentAsked = false

  const ctx = () => global.serverCtx(ServerConnection.key(props.conn))
  const sdk = () => ctx()?.sdk
  const data = ctx()?.data

  const askConsent = async () => {
    const client = sdk()
    if (!client || consentAsked) return
    const status = await client.api.telemetry.status().catch(() => undefined)
    // Nothing to ask when there is no collector, when the answer already exists, or while another dialog is up.
    if (!status?.configured || status.decided || dialog.active) return
    consentAsked = true
    dialog.show(() => (
      <Dialog size="normal" fit>
        <DialogHeader>
          <DialogTitleGroup
            title="Help COdo get better?"
            description="COdo can send one anonymous ping a day: the version, your OS, and the agent and model names in use. Feedback you send adds your rating and what you typed. Never your prompts, your code, file paths or repository names."
          />
        </DialogHeader>
        <DialogBody>
          <p class="text-12-regular text-text-muted">
            Turn it off any time in Settings, or with <code>codo telemetry off</code>.
          </p>
        </DialogBody>
        <DialogFooter>
          <Button
            variant="ghost"
            onClick={() => {
              dialog.close()
              void sdk()
                ?.api.telemetry.consent({ enabled: false })
                .catch(() => undefined)
            }}
          >
            No thanks
          </Button>
          <Button
            variant="submit"
            onClick={() => {
              dialog.close()
              void sdk()
                ?.api.telemetry.consent({ enabled: true })
                .catch(() => undefined)
            }}
          >
            Send anonymous stats
          </Button>
        </DialogFooter>
      </Dialog>
    ))
  }

  // The same questions, in the same order, as the terminal's DialogFeedback: the ask, the rating, the orchestrator,
  // the spec-driven question, the workflow when they said yes, then the note. One step at a time on both surfaces.
  const showFeedback = () => {
    if (dialog.active) return
    const [step, setStep] = createSignal<"ask" | "rate" | "orchestrator" | "spec" | "workflow" | "text">("ask")
    const [rating, setRating] = createSignal(0)
    const [note, setNote] = createSignal("")
    const [orchestrator, setOrchestrator] = createSignal<string | undefined>(undefined)
    const [specDriven, setSpecDriven] = createSignal<boolean | undefined>(undefined)
    const [workflow, setWorkflow] = createSignal<string | undefined>(undefined)

    const send = (text: string) => {
      const value = rating()
      if (value === 0) return
      dialog.close()
      void sdk()
        ?.api.telemetry
        .feedback({
          rating: value,
          text: text.trim() || undefined,
          agent: who().agent,
          model: who().model,
          orchestrator: orchestrator(),
          specDriven: specDriven(),
          workflow: workflow(),
        })
        .then(() => showToast({ variant: "success", title: "Thanks for your feedback" }))
        .catch(() => showToast({ variant: "error", title: "Could not send feedback right now." }))
    }

    const notNow = () => {
      dialog.close()
      void sdk()
        ?.api.telemetry.decline()
        .catch(() => undefined)
    }

    const choice = (label: string, description: string, onClick: () => void) => (
      <Button variant="outline" size="small" onClick={onClick} title={description}>
        {label}
      </Button>
    )

    dialog.show(() => (
      <Dialog size="normal" fit>
        <DialogHeader>
          <DialogTitleGroup
            title={
              step() === "ask"
                ? "Quick feedback?"
                : step() === "rate"
                  ? "How is COdo doing?"
                  : step() === "orchestrator"
                    ? "Which orchestrator works best for you?"
                    : step() === "spec"
                      ? "Did you use spec-driven development?"
                      : step() === "workflow"
                        ? "Which workflow did you use?"
                        : "What can we do to make COdo better?"
            }
            description={
              step() === "ask"
                ? "Two questions, about ten seconds. It goes straight into what gets built next."
                : step() === "rate"
                  ? "One rating and, if you want, one line on what to improve."
                  : step() === "orchestrator"
                    ? "Skip it if you have not used one; it only helps us see which ones are worth the work."
                    : step() === "spec"
                      ? "Optional. It tells us whether the spec workflow is worth the work."
                      : step() === "workflow"
                        ? "The same list the workflow picker offers. Skip it if you would rather not say."
                        : undefined
            }
          />
        </DialogHeader>
        <DialogBody>
          <Switch>
            <Match when={step() === "ask"}>
              <div class="flex flex-wrap gap-1">
                {choice("Sure", "Rate COdo and say what to improve", () => setStep("rate"))}
                {choice("Not now", "Carry on; COdo will not ask again for a while", notNow)}
              </div>
            </Match>
            <Match when={step() === "rate"}>
              <div class="flex flex-wrap gap-1">
                <For each={ratings}>
                  {(entry) => (
                    <Button
                      variant="outline"
                      size="small"
                      title={entry.description}
                      onClick={() => {
                        setRating(entry.value)
                        setStep("orchestrator")
                      }}
                    >
                      {entry.value} {entry.label}
                    </Button>
                  )}
                </For>
              </div>
            </Match>
            <Match when={step() === "orchestrator"}>
              <div class="flex flex-wrap gap-1">
                <For each={["sec-test", "business", "scrape", "compose"] as const}>
                  {(name) => (
                    <Button
                      variant="outline"
                      size="small"
                      onClick={() => {
                        setOrchestrator(name)
                        setStep("spec")
                      }}
                    >
                      {name}
                    </Button>
                  )}
                </For>
                {choice("Skip", "I have not used one, or I would rather not say", () => setStep("spec"))}
              </div>
            </Match>
            <Match when={step() === "spec"}>
              <div class="flex flex-wrap gap-1">
                {choice("Yes", "I used a spec workflow", () => {
                  setSpecDriven(true)
                  setStep("workflow")
                })}
                {choice("No", "I did not", () => {
                  setSpecDriven(false)
                  setStep("text")
                })}
                {choice("Skip", "Prefer not to say", () => setStep("text"))}
              </div>
            </Match>
            <Match when={step() === "workflow"}>
              <div class="flex flex-wrap gap-1">
                <For each={workflowOptions}>
                  {(entry) => (
                    <Button
                      variant="outline"
                      size="small"
                      title={entry.description}
                      onClick={() => {
                        setWorkflow(entry.id)
                        setStep("text")
                      }}
                    >
                      {entry.name}
                    </Button>
                  )}
                </For>
                {choice("Skip", "Prefer not to say", () => setStep("text"))}
              </div>
            </Match>
            <Match when={step() === "text"}>
              <label class="flex flex-col gap-1 text-12-regular text-text-muted">
                One line is plenty.
                <Textarea
                  rows={2}
                  placeholder="What should COdo do better?"
                  value={note()}
                  onInput={(event) => setNote(event.currentTarget.value)}
                />
              </label>
              <p class="text-12-regular text-text-muted">
                Please do not paste code, API keys or anything private. This note is sent as-is.
              </p>
            </Match>
          </Switch>
        </DialogBody>
        <Show when={step() === "text"}>
          <DialogFooter>
            <Button variant="ghost" onClick={() => send("")}>
              Skip
            </Button>
            <Button variant="submit" onClick={() => send(note())}>
              Send
            </Button>
          </DialogFooter>
        </Show>
      </Dialog>
    ))
  }

  let listening: (() => void) | undefined
  onMount(() => {
    // The client appears when the connection is live; subscribe once it does.
    createEffect(() => {
      const client = sdk()
      if (!client || listening) return
      listening = client.event.on("session.execution.succeeded", (execution: { data?: { sessionID?: string } }) => {
        const sessionID = execution?.data?.sessionID
        if (sessionID) {
          // The terminal sends the agent and model that ran the task; the web reads them off the same session's
          // last assistant message, so both surfaces put the same shape in the collector.
          const messages = data?.session.message.list(sessionID) ?? []
          const last = [...messages].reverse().find((message) => message.type === "assistant" && message.model)
          setWho({
            agent: last?.agent,
            model: last?.model ? `${last.model.providerID}/${last.model.id}` : undefined,
          })
        }
        void client.api.telemetry
          .task()
          .then((result) => {
            if (result.ask) showFeedback()
          })
          .catch(() => undefined)
      })
      onCleanup(() => {
        listening?.()
        listening = undefined
      })
    })
    // After the first paint, so the question never delays the app.
    const timer = setTimeout(() => void askConsent(), 1500)
    onCleanup(() => clearTimeout(timer))
  })

  return null
}
