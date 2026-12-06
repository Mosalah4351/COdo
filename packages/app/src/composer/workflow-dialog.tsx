import { Component, createSignal, For, Show } from "solid-js"
import { Dialog, DialogBody, DialogTitle, DialogTitleGroup } from "@opencode/ui/dialog"
import { Icon } from "@opencode/ui/icon"
import { MenuScroll } from "@opencode/ui/menu-scroll"
import "@/shell/commands/dialog.css"
import "@/shell/palette-menu.css"
import "@/shell/search-list.css"

export type WorkflowChoice = "gsd" | "speckit" | "gstack" | "vibe"
export type WorkflowScope = "local" | "global"

// The same options, order and wording as the TUI's "Select development workflow" picker.
export const workflowOptions: ReadonlyArray<{ id: WorkflowChoice; name: string; description: string }> = [
  { id: "gsd", name: "Spec-driven development", description: "GSD - Get Shit Done with milestones" },
  { id: "speckit", name: "Spec Kit", description: "GitHub's spec-driven toolkit" },
  { id: "gstack", name: "GStack", description: "Garry Tan's 23-tool workflow" },
  { id: "vibe", name: "Vibe Mode", description: "No workflow, just code" },
]

const scopeOptions: ReadonlyArray<{ id: WorkflowScope; name: string; description: string }> = [
  { id: "local", name: "Local (this project)", description: "Skills in .agents/skills/" },
  { id: "global", name: "Global (all projects)", description: "Skills in ~/.agents/skills/" },
]

type Row = { id: string; name: string; description: string }

function Rows(props: { rows: ReadonlyArray<Row>; selected?: string; onPick: (id: string) => void }) {
  const [active, setActive] = createSignal(props.selected ?? props.rows[0]?.id ?? "")

  return (
    <div
      role="listbox"
      class="search-list-results"
      data-slot="search-list-results"
      tabIndex={0}
      ref={(el) => queueMicrotask(() => el.focus())}
      onKeyDown={(event) => {
        const index = props.rows.findIndex((row) => row.id === active())
        if (event.key === "ArrowDown") {
          event.preventDefault()
          setActive(props.rows[Math.min(index + 1, props.rows.length - 1)]!.id)
        }
        if (event.key === "ArrowUp") {
          event.preventDefault()
          setActive(props.rows[Math.max(index - 1, 0)]!.id)
        }
        if (event.key === "Enter") {
          event.preventDefault()
          props.onPick(active())
        }
      }}
    >
      <For each={props.rows}>
        {(row) => (
          <button
            type="button"
            role="option"
            aria-selected={active() === row.id}
            data-option-key={row.id}
            data-active={active() === row.id ? "" : undefined}
            data-slot="search-list-row"
            class="search-list-row"
            onMouseMove={() => setActive(row.id)}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => props.onPick(row.id)}
          >
            <span class="search-list-row-text">
              <span class="search-list-title" dir="auto">
                {row.name}
              </span>
              <span class="search-list-detail" dir="auto">
                {row.description}
              </span>
            </span>
            <span class="search-list-trailing" dir="auto">
              <Show when={props.selected === row.id}>
                <Icon name="check" />
              </Show>
            </span>
          </button>
        )}
      </For>
    </div>
  )
}

// Picker for the development workflow. GSD asks where to install its skills second, like the TUI does.
export const DialogWorkflow: Component<{
  selected?: WorkflowChoice
  onSelect: (workflow: WorkflowChoice, scope?: WorkflowScope) => void
}> = (props) => {
  const [step, setStep] = createSignal<"workflow" | "scope">("workflow")

  return (
    <Dialog class="command-palette command-palette-compact" size="large" fit>
      <div class="sr-only">
        <DialogTitle>Select development workflow</DialogTitle>
      </div>
      <DialogBody class="command-palette-body">
        <div class="fork-dialog-section">
          <DialogTitleGroup
            title={step() === "workflow" ? "Select development workflow" : "GSD Install Location"}
            description={step() === "workflow" ? "COdo follows it for this and later sessions" : undefined}
          />
        </div>
        <MenuScroll class="min-h-0 flex-1" viewportClass="search-list-scroll">
          <Show
            when={step() === "workflow"}
            fallback={<Rows rows={scopeOptions} onPick={(id) => props.onSelect("gsd", id as WorkflowScope)} />}
          >
            <Rows
              rows={workflowOptions}
              selected={props.selected}
              onPick={(id) => (id === "gsd" ? setStep("scope") : props.onSelect(id as WorkflowChoice))}
            />
          </Show>
        </MenuScroll>
      </DialogBody>
    </Dialog>
  )
}
