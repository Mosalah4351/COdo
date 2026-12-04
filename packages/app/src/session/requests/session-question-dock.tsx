import type { FormInfo } from "@opencode/client/promise"
import { Show, onMount } from "solid-js"
import { useSettings } from "@/settings/model"
import { useServerSDK } from "@/runtime/server/client"
import { useLanguage } from "@/runtime/i18n/language"
import { neverAskMode } from "@/session/codo-permission-modes"
import { createQuestionDock } from "./question-controller"
import { SessionQuestionDockClassic } from "./session-question-dock-classic"

// Never-ask: answer the form with the first option of every question, without showing the dock. It goes through the
// same question controller the dock uses, so the reply, its retries and its timeout are the real ones.
function NeverAskAnswer(props: { request: FormInfo; onSubmit: () => void }) {
  const sdk = useServerSDK()
  const language = useLanguage()
  const form = createQuestionDock({ sdk, language, request: () => props.request, onSubmit: () => props.onSubmit() })

  onMount(() => {
    const questions = form.questions()
    questions.forEach((question, index) => {
      form.selectTab(index)
      const first = question.options?.[0]
      const value = typeof first === "string" ? first : (first as { value?: string } | undefined)?.value
      if (value) form.pick(value)
    })
    form.reply()
  })

  return <div data-component="codo-never-ask">Never ask is on · answering with the first option</div>
}

export function SessionQuestionDock(props: { request: FormInfo; onSubmit: () => void }) {
  const settings = useSettings()

  return (
    <Show
      when={!neverAskMode()}
      fallback={<NeverAskAnswer request={props.request} onSubmit={() => props.onSubmit?.()} />}
    >
      <SessionQuestionDockClassic {...props} composer={settings.general.questionComposer()} />
    </Show>
  )
}
