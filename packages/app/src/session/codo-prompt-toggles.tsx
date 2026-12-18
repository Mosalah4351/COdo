import { createContext, createSignal, Show, useContext, type Accessor, type JSX } from "solid-js"
import { Portal } from "solid-js/web"
import { projectSettingsKey, useSettings } from "@/settings/model"
import { useServerSDK } from "@/runtime/server/client"
import { neverAskMode, toggleNeverAsk } from "@/session/codo-permission-modes"
import "./codo-prompt-toggles.css"

// The prompt is rendered inside both the session screen and a draft, so the screen that owns the project tells the
// prompt which project the permission switches apply to.
const PromptProject = createContext<Accessor<string | undefined>>()

export function CodoPromptProjectProvider(props: {
  projectID: Accessor<string | undefined>
  children: JSX.Element
}) {
  return <PromptProject.Provider value={props.projectID}>{props.children}</PromptProject.Provider>
}

export function usePromptProjectID() {
  return useContext(PromptProject) ?? (() => undefined)
}

// The two permission modes, next to the prompt: Skip permissions auto-approves every tool prompt for this project and
// still asks once before it turns on; Never ask answers the agent's questions with their first option.
export function CodoPromptToggles() {
  const settings = useSettings()
  const sdk = useServerSDK()
  const projectID = usePromptProjectID()

  const key = () => projectSettingsKey(sdk.scope, projectID())
  const skipping = () => settings.permissions.autoApproves(key())
  const [confirm, setConfirm] = createSignal(false)
  // The prompt frame clips its children, so the confirm is portalled and pinned to the chip.
  const [anchor, setAnchor] = createSignal<{ top: number; right: number }>()
  let chip: HTMLButtonElement | undefined

  const apply = (active: boolean) => {
    const project = key()

    if (!project) settings.permissions.setAutoApproveDefault(active)
    else
      settings.permissions.setAutoApproveOverride(
        project,
        active === settings.permissions.autoApproveDefault() ? undefined : active,
      )
    setConfirm(false)
  }

  const toggleSkip = () => {
    if (!skipping()) {
      const rect = chip?.getBoundingClientRect()
      if (rect) setAnchor({ top: rect.bottom + 6, right: window.innerWidth - rect.right })
      return setConfirm(true)
    }
    apply(false)
  }

  return (
    <span data-component="codo-prompt-toggles">
      <button
        ref={chip}
        type="button"
        data-slot="chip"
        data-on={skipping() ? "" : undefined}
        role="switch"
        aria-checked={skipping()}
        aria-label="Skip permissions"
        title="Skip permissions: every tool prompt in this project runs without asking"
        onClick={toggleSkip}
      >
        <span data-slot="box" />
        skip permissions
      </button>
      <button
        type="button"
        data-slot="chip"
        data-on={neverAskMode() ? "" : undefined}
        role="switch"
        aria-checked={neverAskMode()}
        aria-label="Never ask"
        title="Never ask: answer the agent's questions with their first option"
        onClick={() => toggleNeverAsk()}
      >
        <span data-slot="box" />
        never ask
      </button>
      <Show when={confirm() && anchor()}>
        {(position) => (
          <Portal>
            <div data-slot="confirm-backdrop" onClick={() => setConfirm(false)} />
            <div
              data-slot="confirm"
              role="dialog"
              aria-label="Turn on skip permissions"
              style={{ top: `${position().top}px`, right: `${position().right}px` }}
            >
              <p>Every tool prompt in this project runs without asking until you turn this off.</p>
              <div data-slot="actions">
                <button type="button" data-slot="on" onClick={() => apply(true)}>
                  Turn on
                </button>
                <button type="button" data-slot="off" onClick={() => setConfirm(false)}>
                  Cancel
                </button>
              </div>
            </div>
          </Portal>
        )}
      </Show>
    </span>
  )
}
