import { createSignal, Match, Switch } from "solid-js"
import { DialogPrompt } from "../ui/dialog-prompt"
import { DialogSelect } from "../ui/dialog-select"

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
export function DialogFeedback(props: {
  onDecline: () => void
  onSubmit: (rating: number, text: string) => void
}) {
  const [step, setStep] = createSignal<"ask" | "rate" | "text">("ask")
  const [rating, setRating] = createSignal(0)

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
            setStep("text")
          }}
          onCancel={() => props.onDecline()}
        />
      </Match>
      <Match when={step() === "text"}>
        <DialogPrompt
          title="What should COdo do better?"
          placeholder="One line is plenty. Do not paste code, keys or anything private"
          onConfirm={(value) => props.onSubmit(rating(), value)}
          onCancel={() => props.onSubmit(rating(), "")}
        />
      </Match>
    </Switch>
  )
}
