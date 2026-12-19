import { onMount } from "solid-js"
import { showToast } from "@opencode/ui/toast"
import { authTokenFromCredentials } from "@/runtime/server/api"
import { useServer } from "@/runtime/server/current"
import { ServerConnection } from "@/runtime/server/registry"

/**
 * The server's own update answer, for the browser. The package and the version come from the server, so this window
 * can offer an install without ever naming what to install, and the approval it sends back is the one minted with the
 * state the person saw.
 */
type UpdateState = {
  package: string
  current: string
  latest?: string
  notes: { title: string; body: string }[]
  installable: boolean
  reason?: string
  approval: string
}

type UpdateResult = { started: boolean; message: string }

function endpoint(conn: ServerConnection.Any, path: string) {
  const http = ServerConnection.http(conn)
  if (!http) throw new Error("This server has no address to ask.")
  return { http, url: new URL(path, http.url.endsWith("/") ? http.url : `${http.url}/`) }
}

async function request<T>(conn: ServerConnection.Any, path: string, init?: RequestInit): Promise<T> {
  const { http, url } = endpoint(conn, path)
  const response = await fetch(url, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(http.password ? { Authorization: `Basic ${authTokenFromCredentials({ password: http.password })}` } : {}),
      ...(init?.headers ?? {}),
    },
  })
  if (!response.ok) throw new Error(`The server answered ${response.status}.`)
  return (await response.json()) as T
}

/** Tells the window once, on load, when the server it is connected to knows about a newer COdo. */
export function CodoUpdateNotice() {
  // The shell also renders outside a server scope (the connect screen), where there is nothing to ask.
  let server: ReturnType<typeof useServer> | undefined
  try {
    server = useServer()
  } catch {
    return null
  }
  if (!server) return null

  const install = async (state: UpdateState) => {
    try {
      const result = await request<UpdateResult>(server.conn, "api/codo/update", {
        method: "POST",
        body: JSON.stringify({ approval: state.approval }),
      })
      showToast({
        variant: result.started ? "success" : "error",
        title: result.started ? `Updating to v${state.latest}` : "Update not started",
        description: result.message,
        duration: 12_000,
      })
    } catch (error) {
      showToast({
        variant: "error",
        title: "Update failed",
        description: error instanceof Error ? error.message : String(error),
      })
    }
  }

  onMount(() => {
    void (async () => {
      let state: UpdateState
      try {
        state = await request<UpdateState>(server!.conn, "api/codo/update")
      } catch (error) {
        return
      }
      if (!state.latest || state.latest === state.current) return
      showToast({
        title: `COdo v${state.current} → v${state.latest} available`,
        description: state.installable
          ? "This window can install it on the computer running the server."
          : (state.reason ?? "Run codo update in a terminal to install it."),
        duration: 12_000,
        actions: state.installable
          ? [{ label: "Update", variant: "primary" as const, onClick: () => void install(state) }]
          : undefined,
      })
    })()
  })

  return null
}
