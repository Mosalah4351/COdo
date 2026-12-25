import { Telemetry } from "@opencode/util/telemetry"
import { onCleanup, onMount } from "solid-js"
import { useConfig } from "../config"
import { DialogFeedback } from "../component/dialog-feedback"
import { DialogTelemetryConsent, type ConsentChoice } from "../component/dialog-telemetry-consent"
import { useData } from "./data"
import { useEvent } from "./event"
import { createSimpleContext } from "./helper"
import { useLog } from "./log"
import { useDialog } from "../ui/dialog"
import { useToast } from "../ui/toast"
import { useTuiApp, useTuiPaths } from "./runtime"

/**
 * Anonymous usage and in-app feedback, wired to the two moments that matter: the first launch on a machine that has
 * not answered yet, and a finished task. Both are offers, never interruptions: nothing is sent before the user says
 * yes, and a dialog that is already on screen wins.
 */
export const { use: useTelemetry, provider: TelemetryProvider } = createSimpleContext({
  name: "Telemetry",
  init: () => {
    const app = useTuiApp()
    const paths = useTuiPaths()
    const config = useConfig()
    const data = useData()
    const event = useEvent()
    const dialog = useDialog()
    const toast = useToast()
    const log = useLog({ component: "telemetry" })

    const telemetry = new Telemetry({
      state: paths.state,
      setting: () => config.data.telemetry?.enabled,
      version: app.version,
      channel: app.channel,
    })

    // One consent question per launch: an answer and "later" both end it until the next start.
    let consentAsked = false

    const save = async (enabled: boolean) => {
      await config
        .update((draft) => {
          draft.telemetry = { ...draft.telemetry, enabled }
        })
        .catch((error) => log.error("failed to save the telemetry setting", { error }))
    }

    const ask = () => {
      const status = telemetry.status()
      // Nothing to ask when there is no collector to send to, or when the user already answered.
      if (!status.configured || status.decided || consentAsked) return
      if (dialog.stack.length > 0) return
      consentAsked = true
      dialog.replace(
        () => (
          <DialogTelemetryConsent
            onChoose={(choice: ConsentChoice) => {
              // "later" leaves the question unanswered, so the next launch asks once more.
              if (choice === "later") return
              void save(choice === "on").then(() => {
                // Say yes and the first ping goes out now rather than at the next start.
                if (choice === "on") void telemetry.heartbeat()
              })
            }}
          />
        ),
        () => {},
      )
    }

    const showFeedback = (agent: string | undefined, model: string | undefined) => {
      if (dialog.stack.length > 0) return
      dialog.replace(() => (
        <DialogFeedback
          onDecline={() => {
            dialog.clear()
            telemetry.decline()
          }}
          onSubmit={(rating, text, orchestrator, specDriven, workflow) => {
            dialog.clear()
            void telemetry.feedback({ rating, text, agent, model, orchestrator, specDriven, workflow }).then((sent) =>
              toast.show({
                message: sent ? "Thanks for your feedback" : "Could not send feedback right now.",
                variant: sent ? "success" : "warning",
                duration: 4000,
              }),
            )
          }}
        />
      ))
    }

    onCleanup(
      event.on("session.execution.succeeded", (execution) => {
        const info = data.session.get(execution.data.sessionID)
        // A subagent's turn is part of the task that started it, not a task of its own.
        if (info?.parentID) return
        const result = telemetry.recordTask()
        if (!result.ask) return
        showFeedback(info?.agent, info?.model ? `${info.model.providerID}/${info.model.id}` : undefined)
      }),
    )

    onMount(() => {
      // After the first frame: the prompt is drawn and usable while this waits.
      const timer = setTimeout(ask, 1200)
      onCleanup(() => clearTimeout(timer))
    })

    return { telemetry, status: () => telemetry.status(), ask }
  },
})
