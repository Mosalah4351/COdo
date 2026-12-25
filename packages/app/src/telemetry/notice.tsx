import { useDialog } from "@opencode/ui/context/dialog"
import { Button } from "@opencode/ui/button"
import { showToast } from "@opencode/ui/toast"
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { Textarea } from "@opencode/ui/textarea"
import { createEffect, createSignal, For, onCleanup, onMount, Show } from "solid-js"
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

  const showFeedback = () => {
    if (dialog.active) return
    setRating(0)
    setNote("")
    dialog.show(() => (
      <Dialog size="normal" fit>
        <DialogHeader>
          <DialogTitleGroup
            title="How is COdo doing?"
            description="One rating and, if you want, one line on what to improve."
          />
        </DialogHeader>
        <DialogBody>
          <div class="flex flex-wrap gap-1">
            <For each={ratings}>
              {(entry) => (
                <Button
                  variant={rating() === entry.value ? "submit" : "outline"}
                  size="small"
                  onClick={() => setRating(entry.value)}
                >
                  {entry.value} {entry.label}
                </Button>
              )}
            </For>
          </div>
          <Textarea
            rows={2}
            placeholder="What should COdo do better? (optional)"
            value={note()}
            onInput={(event) => setNote(event.currentTarget.value)}
          />
          <p class="text-12-regular text-text-muted">
            Please do not paste code, API keys or anything private. This note is sent as-is.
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
            Turn stats off
          </Button>
          <Button
            variant="submit"
            disabled={rating() === 0 || sending()}
            onClick={() => {
              const value = rating()
              if (value === 0) return
              setSending(true)
              dialog.close()
              void sdk()
                ?.api.telemetry.feedback({
                  rating: value,
                  text: note().trim() || undefined,
                  agent: who().agent,
                  model: who().model,
                })
                .then(() => showToast({ variant: "success", title: "Thanks, that helps." }))
                .catch(() => showToast({ variant: "error", title: "Could not send feedback right now." }))
                .finally(() => setSending(false))
            }}
          >
            Send
          </Button>
        </DialogFooter>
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
