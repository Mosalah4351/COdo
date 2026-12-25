import { createSignal, onCleanup, onMount } from "solid-js"
import { createSimpleContext } from "./helper"
import { useLog } from "./log"
import { useStorage } from "./storage"
import { useEvent } from "./event"
import { errorMessage } from "../util/error"
import { useExit } from "./exit"
import { useEpilogue } from "./epilogue"
import { useDialog } from "../ui/dialog"
import { DialogUpdate } from "../component/dialog-update"

type ClientNotice = { readonly type: "available" | "installed"; readonly version: string }
type Notice = ClientNotice & ({ readonly source: "client" } | { readonly source: "server"; readonly remote: boolean })
export type UpdateState =
  | ClientNotice
  // The check found nothing newer. It carries the running version so the dialog can name it, and it is a state
  // of its own so "nothing to install" never renders as "Update successful".
  | { readonly type: "current"; readonly version?: string }
  | { readonly type: "installing"; readonly version: string }
  | { readonly type: "failed"; readonly message: string }

/** One line of a release's What's New list. */
export type ReleaseNote = { readonly title: string; readonly body: string }

export type UpdateSource = {
  readonly remote: boolean
  readonly subscribe: (notify: (notice: ClientNotice) => void) => () => void
  readonly check: (
    signal: AbortSignal,
    onInstall: (version: string) => void,
  ) => Promise<
    | ClientNotice
    | { readonly type: "current"; readonly version?: string }
    | { readonly type: "unavailable"; readonly message: string }
    | undefined
  >
  readonly apply: (version: string) => Promise<void>
  /** What's New for a version, from whichever release feed the build carries. */
  readonly notes?: (version: string, signal: AbortSignal) => Promise<readonly ReleaseNote[]>
}

/**
 * Whether opening the update dialog has to ask the release feed again. A manual ask (/update or its palette row) is a
 * question about now, so it asks unless an install is already running or finished. The automatic surfaces answer from
 * the six-hour cache instead: that one is a hint, not a user action.
 */
export function mustAskFeed(origin: "manual" | "notification", state: UpdateState | undefined) {
  if (origin !== "manual") return false
  return state?.type !== "installing" && state?.type !== "installed"
}

export const { use: useUpdateNotification, provider: UpdateNotificationProvider } = createSimpleContext({
  name: "UpdateNotification",
  init: (props: { updater?: UpdateSource; current?: string }) => {
    const event = useEvent()
    const exit = useExit()
    const epilogue = useEpilogue()
    const dialog = useDialog()
    const log = useLog({ component: "update-notification" })
    const [state, setState] = createSignal<UpdateState>()
    const [notification, setNotification] = createSignal<Notice>()
    const [notes, setNotes] = createSignal<readonly ReleaseNote[]>([])
    const [notifications, markNotification] = useStorage().store<{ versions: string[] }>("update-notifications", {
      initial: { versions: [] },
    })
    // A machine that starts ten times a day should not ask the registry ten times, so the answer is kept for six
    // hours. A cache written by a different running version (an update landed) is ignored rather than trusted.
    const CACHE_TTL = 6 * 60 * 60_000
    const [cache, setCache] = useStorage().store<{
      current?: string
      latest?: string
      newer?: boolean
      checkedAt?: number
    }>("update-check", { initial: {} })

    const notify = (notice: Notice) => {
      if (!props.updater) return
      // Every way out of the TUI after a local install tells the user to start the new version.
      if (notice.type === "installed" && !(notice.source === "server" && notice.remote))
        epilogue.updatedVersion(notice.version)
      if (
        notifications.versions.includes(`${notice.source}:${notice.version}`) ||
        (notice.source === "client" && notifications.versions.includes(notice.version))
      )
        return
      setNotification((current) => {
        if (notice.source === "server" && current?.source === "client") return current
        return notice
      })
    }

    const dismiss = () => {
      const current = notification()
      if (!current) return
      setNotification(undefined)
      // Only interactions with the automatic notification update its history.
      void markNotification((draft) => {
        draft.versions = [...draft.versions, `${current.source}:${current.version}`].slice(-100)
      }).catch((error) => log.error("failed to persist update notification", { error }))
    }

    const install = async () => {
      const updater = props.updater
      const current = state()
      if (!updater || !current || current.type !== "available") return
      setState({ type: "installing", version: current.version })
      await updater.apply(current.version).then(
        () => {
          epilogue.updatedVersion(current.version)
          setState({ type: "installed", version: current.version })
          // The home line reads the notification, and there is nothing left to install.
          setNotification(undefined)
        },
        (error) => setState({ type: "failed", message: errorMessage(error) }),
      )
    }

    type CheckResult = UpdateState | { readonly type: "unavailable"; readonly message: string }

    const settle = (result: CheckResult | undefined) => {
      if (!result) return
      if (result.type === "unavailable") return result.message
      if (result.type === "installed") epilogue.updatedVersion(result.version)
      setState(result)
      if (result.type === "available") notify({ source: "client", type: "available", version: result.version })
    }

    const check = async (signal: AbortSignal) => {
      const updater = props.updater
      if (!updater || state()?.type === "installing") return
      const result = await updater
        .check(signal, (version) => {
          if (!signal.aborted) setState({ type: "installing", version })
        })
        .finally(() => {
          if (state()?.type === "installing") setState(undefined)
        })
      if (signal.aborted) return
      if (result?.type === "available" || result?.type === "current") {
        void setCache((draft) => {
          draft.current = props.current
          draft.latest = result.type === "available" ? result.version : props.current
          draft.newer = result.type === "available"
          draft.checkedAt = Date.now()
        }).catch((error) => log.error("failed to persist update check", { error }))
      }
      return settle(result)
    }

    /**
     * The start-of-run check. It answers from the cache when the cache is fresh and was written by this version,
     * so a machine that starts often does not hit the registry every time; otherwise it asks once, in the
     * background. A slow or offline answer leaves no notice at all rather than an error on screen.
     */
    const startup = (signal: AbortSignal) => {
      const fresh = !!cache.checkedAt && Date.now() - cache.checkedAt < CACHE_TTL && cache.current === props.current
      if (fresh && cache.latest) {
        if (cache.newer) return settle({ type: "available", version: cache.latest })
        return settle({ type: "current", version: props.current })
      }
      return void check(signal)
    }

    const loadNotes = async (version: string) => {
      const fetchNotes = props.updater?.notes
      if (!fetchNotes) return
      const controller = new AbortController()
      const result = await fetchNotes(version, controller.signal).catch(() => [])
      setNotes(result)
    }

    const restart = () => {
      const current = state()
      if (current?.type !== "installed") return
      exit()
    }

    // A check that also loads the What's New list once it names a version: a manual open has no cached version to
    // read notes for, so the notes arrive with the answer instead of before it.
    const checkFresh = async (signal: AbortSignal) => {
      const message = await check(signal)
      const result = state()
      if (result?.type === "available") void loadNotes(result.version)
      return message
    }

    const open = (origin: "manual" | "notification") => {
      if (!props.updater) return
      // Asking for an update is a question about now, so it never answers from the six-hour cache: the registry is
      // asked again and the cache is only rewritten as a side effect. A failed ask says it could not check rather
      // than repeating a cached "you are up to date", which is the wrong answer stated with confidence.
      if (mustAskFeed(origin, state())) {
        setState(undefined)
        setNotes([])
        dialog.replace(() => (
          <DialogUpdate
            notes={notes}
            check={checkFresh}
            state={state}
            skip={dismiss}
            install={install}
            restart={restart}
          />
        ))
        return
      }
      const current = notification()
      const known = current && (current.source === "client" || !current.remote) ? current : undefined
      if (origin === "notification" && !known) return
      const active = state()
      // The notification can predate an installation through /update.
      if (known && active?.type !== "installing" && !(active?.type === "installed" && active.version === known.version))
        setState({ type: known.type, version: known.version })
      const status = state()?.type
      const pending = state()
      const version =
        known?.version ??
        (pending?.type === "available" || pending?.type === "installing" || pending?.type === "installed"
          ? pending.version
          : undefined)
      if (version) void loadNotes(version)
      dialog.replace(() => (
        <DialogUpdate
          notes={notes}
          check={status === undefined || status === "failed" ? check : undefined}
          state={state}
          skip={dismiss}
          install={install}
          restart={restart}
        />
      ))
    }

    onMount(() => {
      if (!props.updater) return
      onCleanup(props.updater.subscribe((notice) => notify({ ...notice, source: "client" })))
      const controller = new AbortController()
      onCleanup(() => controller.abort())
      // The home line, the startup notice and the palette entry read this, so it runs at start rather than on
      // demand. Nothing waits on it: the prompt is already drawn while this resolves.
      startup(controller.signal)
    })

    onCleanup(
      event.on("installation.update-available", (event) =>
        notify({
          source: "server",
          remote: props.updater?.remote ?? false,
          type: "available",
          version: event.data.version,
        }),
      ),
    )
    onCleanup(
      event.on("installation.updated", (event) =>
        notify({
          source: "server",
          remote: props.updater?.remote ?? false,
          type: "installed",
          version: event.data.version,
        }),
      ),
    )

    return {
      notification,
      dismiss,
      open: props.updater ? open : undefined,
    }
  },
})
