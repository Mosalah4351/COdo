import { createMemo, createResource, For, Show, createSignal } from "solid-js"
import { Button } from "@opencode/ui/button"
import { useDialog } from "@opencode/ui/context/dialog"
import { Dialog, DialogBody, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { ServerConnection, useServers } from "@/runtime/server/registry"
import { authTokenFromCredentials } from "@/runtime/server/api"
import { showToast } from "@/shell/notifications/toast"

/**
 * The server's answer to "is there a newer COdo?". Every field that decides what an install would fetch
 * comes from the server: this page never names a package or a version of its own.
 */
export type UpdateState = {
  package: string
  current: string
  latest?: string
  notes: { title: string; body: string }[]
  installable: boolean
  reason?: string
  approval: string
}

type Http = { url: string; password?: string }

function endpoint(http: Http) {
  return new URL("api/codo/update", http.url.endsWith("/") ? http.url : `${http.url}/`).href
}

function headers(http: Http): Record<string, string> {
  const base = { "content-type": "application/json", accept: "application/json" }
  return http.password
    ? { ...base, Authorization: `Basic ${authTokenFromCredentials({ password: http.password })}` }
    : base
}

export async function loadUpdateState(http: Http, fetcher: typeof fetch = fetch): Promise<UpdateState | undefined> {
  const response = await fetcher(endpoint(http), { headers: headers(http) }).catch(() => undefined)
  if (!response?.ok) return
  return (await response.json().catch(() => undefined)) as UpdateState | undefined
}

export async function installUpdate(http: Http, approval: string, fetcher: typeof fetch = fetch) {
  const response = await fetcher(endpoint(http), {
    method: "POST",
    headers: headers(http),
    // Only the approval travels: the package and version are the server's, so a page cannot choose them.
    body: JSON.stringify({ approval }),
  }).catch(() => undefined)
  if (!response?.ok) return { started: false, message: "The server did not answer." }
  return (await response.json().catch(() => undefined)) as { started: boolean; message: string } | undefined
}

export function DialogCodoUpdate(props: {
  state: UpdateState
  onInstall: (approval: string) => Promise<void>
  onCancel: () => void
}) {
  const dialog = useDialog()
  const [busy, setBusy] = createSignal(false)
  const latest = () => props.state.latest ?? props.state.current

  const install = async () => {
    setBusy(true)
    try {
      await props.onInstall(props.state.approval)
    } finally {
      setBusy(false)
      dialog.close()
    }
  }

  return (
    <Dialog fit>
      <DialogHeader>
        <DialogTitleGroup
          title={`Update COdo to ${latest()}`}
          description={`This installs ${props.state.package}@${latest()} on this machine, with the package manager that owns this copy. The version comes from the server, not from this page.`}
        />
      </DialogHeader>
      <DialogBody>
        <div class="flex flex-col gap-4 pl-6 pr-2.5 pb-3">
          <Show when={props.state.notes.length > 0} fallback={<p class="text-14-regular text-text-weak">No release notes were published for {latest()}.</p>}>
            <ul class="flex flex-col gap-2">
              <For each={props.state.notes}>
                {(note) => (
                  <li class="text-14-regular text-text-base">
                    <span class="text-text-strong">{note.title}</span>
                    <Show when={note.body}>
                      <span class="text-text-weak"> {note.body}</span>
                    </Show>
                  </li>
                )}
              </For>
            </ul>
          </Show>
          <div class="flex justify-end gap-2">
            <Button variant="ghost" size="large" disabled={busy()} onClick={props.onCancel}>
              Not now
            </Button>
            <Button variant="contrast" size="large" disabled={busy()} onClick={() => void install()}>
              {busy() ? "Installing…" : `Install ${latest()}`}
            </Button>
          </div>
        </div>
      </DialogBody>
    </Dialog>
  )
}

/** The web's update entry point: what the server offers, and one confirm before anything installs. */
export function SettingsAboutUpdate(props: { active: boolean }) {
  // Settings renders outside a session's server context, so the connection comes from the registry rather
  // than from a provider: the same server the app is talking to, whichever tab opened Settings.
  const servers = useServers()
  const dialog = useDialog()
  const [nonce, setNonce] = createSignal(0)
  const http = createMemo(() => {
    const connection = servers.visible[0] ?? servers.list[0]
    return connection ? ServerConnection.http(connection) : undefined
  })

  // `initialValue` puts the resource in the ready state from the first render. Without it every read of the
  // resource suspends, and this surface has no Suspense boundary, so opening About painted nothing until the
  // version check settled (about ten seconds on a cold server).
  const [state] = createResource(
    () => (props.active && http() ? { http: http()!, nonce: nonce() } : undefined),
    (target) => loadUpdateState(target.http),
    { initialValue: undefined },
  )

  const install = async (approval: string) => {
    const target = http()
    if (!target) return
    const result = await installUpdate(target, approval)
    showToast(
      result?.started
        ? { variant: "success", title: result.message }
        : { variant: "error", title: result?.message ?? "The update did not start." },
    )
    setNonce((value) => value + 1)
  }

  // Read the resource through its non-suspending accessor: reading `state()` while the version check is in
  // flight suspends the whole settings surface, which has no boundary here, so About used to render blank
  // until the request settled.
  const snapshot = () => state.latest

  const open = () => {
    const current = snapshot()
    if (!current) return
    dialog.show(() => (
      <DialogCodoUpdate state={current} onInstall={install} onCancel={() => dialog.close()} />
    ))
  }

  return (
    <div class="flex w-full flex-col items-center gap-1 text-center" data-slot="settings-about-update">
      <Show when={snapshot()?.latest && snapshot()!.latest !== snapshot()!.current} fallback={
        <span class="text-14-regular text-text-weak">
          {state.loading ? "Checking for updates…" : (snapshot()?.reason ?? "COdo is up to date.")}
        </span>
      }>
        <span class="text-14-regular text-text-base">
          COdo {snapshot()!.latest} is available. You are on {snapshot()!.current}.
        </span>
        <div class="flex w-full justify-center gap-2 pt-1">
          <Button variant="contrast" size="large" disabled={!snapshot()!.installable} onClick={open}>
            Update to {snapshot()!.latest}
          </Button>
        </div>
      </Show>
    </div>
  )
}
