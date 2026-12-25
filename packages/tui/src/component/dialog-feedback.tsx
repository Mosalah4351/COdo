import { createSignal, Match, Switch } from "solid-js"
import { DialogPrompt } from "../ui/dialog-prompt"
import { DialogSelect } from "../ui/dialog-select"
import { workflowOptions } from "../workflow/selector"

const ratings = [
  { value: 1, title: "Not good", description: "Something is in the way of real work" },
  { value: 2, title: "Could be better", description: "It works, but it costs me time" },
  { value: 3, title: "Fine", description: "Does the job" },
  { value: 4, title: "Good", description: "I would reach for it again" },
  { value: 5, title: "Excellent", description: "I would tell someone about it" },
]

/**
 * The feedback flow, in the shape asked for: one small question while the user is already working, then the rating,
 * then one optional line. Declining costs nothing and is remembered.
 */
const orchestrators = ["sec-test", "business", "scrape", "compose"] as const

export function DialogFeedback(props: {
  onDecline: () => void
  onSubmit: (rating: number, text: string, orchestrator?: string, specDriven?: boolean, workflow?: string) => void
}) {
  const [step, setStep] = createSignal<"ask" | "rate" | "orchestrator" | "spec" | "workflow" | "text">("ask")
  const [rating, setRating] = createSignal(0)
  const [orchestrator, setOrchestrator] = createSignal<string | undefined>(undefined)
  const [specDriven, setSpecDriven] = createSignal<boolean | undefined>(undefined)
  const [workflow, setWorkflow] = createSignal<string | undefined>(undefined)

  return (
    <Switch>
      <Match when={step() === "ask"}>
        <DialogSelect<"yes" | "no">
          title="Quick feedback?"
          description="Two questions, about ten seconds. It goes straight into what gets built next."
          renderFilter={false}
          options={[
            { title: "Sure", value: "yes", description: "Rate COdo and say what to improve" },
            { title: "Not now", value: "no", description: "Carry on; COdo will not ask again for a while" },
          ]}
          onSelect={(option) => {
            if (option.value === "no") return props.onDecline()
            setStep("rate")
          }}
          onCancel={() => props.onDecline()}
        />
      </Match>
      <Match when={step() === "rate"}>
        <DialogSelect<number>
          title="How is COdo doing?"
          renderFilter={false}
          options={ratings.map((entry) => ({
            title: `${entry.value}  ${entry.title}`,
            value: entry.value,
            description: entry.description,
          }))}
          onSelect={(option) => {
            setRating(option.value)
            setStep("orchestrator")
          }}
          onCancel={() => props.onDecline()}
        />
      </Match>
      <Match when={step() === "orchestrator"}>
        <DialogSelect<string>
          title="Which orchestrator works best for you?"
          description="Skip it if you have not used one; it only helps us see which ones are worth the work."
          renderFilter={false}
          options={[
            ...orchestrators.map((name) => ({ title: name, value: name })),
            { title: "Skip", value: "skip", description: "I have not used one, or I would rather not say" },
          ]}
          onSelect={(option) => {
            setOrchestrator(option.value === "skip" ? undefined : option.value)
            setStep("spec")
          }}
          onCancel={() => setStep("spec")}
        />
      </Match>
      <Match when={step() === "spec"}>
        <DialogSelect<string>
          title="Did you use spec-driven development?"
          description="Optional. It tells us whether the spec workflow is worth the work."
          renderFilter={false}
          options={[
            { title: "Yes", value: "yes" },
            { title: "No", value: "no" },
            { title: "Skip", value: "skip", description: "Prefer not to say" },
          ]}
          onSelect={(option) => {
            const yes = option.value === "skip" ? undefined : option.value === "yes"
            setSpecDriven(yes)
            setStep(yes ? "workflow" : "text")
          }}
          onCancel={() => setStep("text")}
        />
      </Match>
      <Match when={step() === "workflow"}>
        <DialogSelect<string>
          title="Which workflow did you use?"
          description="The same list the workflow picker offers. Skip it if you would rather not say."
          renderFilter={false}
          options={[
            ...workflowOptions.map((entry) => ({ title: entry.name, value: String(entry.id), description: entry.description })),
            { title: "Skip", value: "skip" },
          ]}
          onSelect={(option) => {
            setWorkflow(option.value === "skip" ? undefined : option.value)
            setStep("text")
          }}
          onCancel={() => setStep("text")}
        />
      </Match>
      <Match when={step() === "text"}>
        <DialogPrompt
          title="What can we do to make COdo better?"
          placeholder="One line is plenty. Do not paste code, keys or anything private"
          onConfirm={(value) => props.onSubmit(rating(), value, orchestrator(), specDriven(), workflow())}
          onCancel={() => props.onSubmit(rating(), "", orchestrator(), specDriven(), workflow())}
        />
      </Match>
    </Switch>
  )
}
