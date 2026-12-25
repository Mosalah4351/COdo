import { Goal } from "@opencode/schema/goal"
import { SmartJudge } from "@opencode/schema/smart-judge"
import { IconButton } from "@opencode/ui/icon-button"
import { Icon } from "@opencode/ui/icon"
import { useDialog } from "@opencode/ui/context/dialog"
import { createEffect, createMemo, createSignal, For, on, onCleanup, Show, type Accessor } from "solid-js"
import { useServer } from "@/runtime/server/current"
import { useServerSDK } from "@/runtime/server/client"
import { CodoConfetti } from "@/components/codo-confetti"
import "./codo-deck.css"
import { useLanguage } from "@/runtime/i18n/language"
import { useCodoStatus } from "@/session/codo-status"
import { usePluginHost } from "@/runtime/plugin/host"
import { usePluginAttachment } from "@/runtime/plugin/attachment"

// COdo dock: the goal and smart-judge state of a session, ported from the TUI dock
// (packages/tui/src/feature-plugins/codo/dock.tsx). Fetches through each plugin's RPC and
// keeps current from its `changed` events; a change during a fetch is newer, so each takes a turn.
export function useCodoState(sessionID: Accessor<string | undefined>, directory: Accessor<string | undefined>) {
  const server = useServer()
  const [goal, setGoal] = createSignal<Goal.State>()
  const [judge, setJudge] = createSignal<SmartJudge.State>()
  const turn = { value: 0 }

  const load = (id: string) => {
    const current = ++turn.value
    const api = server.ctx.sdk.api
    const options = directory() ? { location: { directory: directory()! } } : undefined
    // A server without the plugins answers with an error, and the session shows neither.
    void api
      .rpc(Goal.Definition)
      .get({ sessionID: id }, options)
      .then(
        (next) => {
          if (current === turn.value && sessionID() === id) setGoal(next ?? undefined)
        },
        () => undefined,
      )
    void api
      .rpc(SmartJudge.Definition)
      .get({ sessionID: id }, options)
      .then(
        (next) => {
          if (current === turn.value && sessionID() === id) setJudge(next ?? undefined)
        },
        () => undefined,
      )
  }

  onCleanup(
    server.ctx.sdk.api.rpc(Goal.Definition).events.on("changed", (event) => {
      if (event.data.sessionID !== sessionID()) return
      turn.value++
      setGoal(event.data.goal ?? undefined)
    }),
  )
  onCleanup(
    server.ctx.sdk.api.rpc(SmartJudge.Definition).events.on("changed", (event) => {
      if (event.data.sessionID !== sessionID()) return
      turn.value++
      setJudge(event.data.state ?? undefined)
    }),
  )
  // The directory is what the read is addressed to, so a session that arrives before its location does reloads once
  // the location is known: without it the read lands on the server's default location and finds nothing.
  createEffect(
    on([sessionID, directory], ([id]) => {
      setGoal(undefined)
      setJudge(undefined)
      if (id) load(id)
    }),
  )

  return { goal, judge }
}

export function goalLabel(t: (key: string) => string | undefined, goal: Goal.State) {
  if (goal.status === "complete") return t("codo.status.goal.met")
  if (goal.status === "paused") return t("codo.status.goal.paused")
  return t("codo.status.goal.active")
}

export function judgeLabel(t: (key: string) => string | undefined, judge: SmartJudge.State) {
  if (judge.status === "met") return t("codo.dock.judge.met")
  if (judge.status === "impossible") return t("codo.dock.judge.impossible")
  if (judge.status === "released") return t("codo.dock.judge.released")
  return judge.attempt > 0
    ? t("codo.dock.judge.progress")?.replace("{{attempt}}", `${judge.attempt}`).replace("{{max}}", `${judge.maxAttempts}`)
    : t("codo.dock.judge.armed")
}

export const VERDICT_CLASS: Record<SmartJudge.Round["verdict"], string> = {
  met: "text-v2-state-fg-success",
  unmet: "text-v2-state-fg-warning",
  impossible: "text-v2-state-fg-danger",
  released: "text-v2-text-text-muted",
}

export function judgeStatusClass(judge: SmartJudge.State) {
  if (judge.status === "met") return "text-v2-state-fg-success"
  if (judge.status === "impossible") return "text-v2-state-fg-danger"
  if (judge.status === "released") return "text-v2-text-text-muted"
  return "text-v2-state-fg-warning"
}


// One row of the review panel's change set: the same diff rows the panel lists, so the card and the panel beside it
// never disagree. A folder row is the panel's folded untracked directory, which ends in "/" and carries no counts.
type ChangedFile = { file: string; additions: number; deletions: number; status?: string }
type ReviewDiffRow = ChangedFile & { patch?: string; more?: boolean }

// The COdo deck: three cards above the composer, the web counterpart of the TUI dock. GOAL shows the goal and the
// judge, CHANGES the files the session touched in the working tree, TOOLS the MCP servers and the permission switch.
export function CodoDock(props: {
  sessionID: Accessor<string | undefined>
  directory: Accessor<string | undefined>
  projectID?: Accessor<string | undefined>
}) {
  const language = useLanguage()
  const t = (key: string) => language.t(key as Parameters<typeof language.t>[0])
  const { goal, judge } = useCodoState(props.sessionID, props.directory)
  const sdk = useServerSDK()
  const dialog = useDialog()
  const status = useCodoStatus(props.directory)
  const [confetti, setConfetti] = createSignal(0)
  const [changes, setChanges] = createSignal<ChangedFile[]>([])
  // Whether there is any git history here at all. An empty change set is not the same as a clean tree: outside a
  // repository the diff is empty because there is nothing to diff against, and saying "no changes" there is a lie.
  const [noHistory, setNoHistory] = createSignal(false)
  // The card lists three files and folds the rest; "+N more" opens the whole set, and the list scrolls inside its
  // own box so a session that touched forty files never grows the card over the transcript.
  const [showAll, setShowAll] = createSignal(false)

  // Confetti once when the goal turns met (or the judge does), never for a state that was already met on load.
  const met = createMemo(() => goal()?.status === "complete" || judge()?.status === "met")
  createEffect(
    on(
      [met, props.sessionID],
      ([now, id], prev) => {
        if (!prev || prev[1] !== id) return
        if (now && !prev[0]) setConfetti((n) => n + 1)
      },
      { defer: false },
    ),
  )

  const host = usePluginHost()
  const attachment = usePluginAttachment()

  // A changed file opens in the review panel on that file's diff, through the review plugin's own link handler: it
  // opens the panel and focuses the file in the panel's existing selection, so the deck adds no second selection
  // model. The link carries the review origin and the mounted session ref, which is what that handler routes on.
  const openFile = (path: string) => {
    const session = attachment.current()

    if (session) host.links.open({ href: path, origin: "review", session })
  }

  // The GOAL card opens the goal dialog: the card states the goal, so clicking it is where a goal is set or replaced.
  const openGoal = () => {
    const sessionID = props.sessionID()
    if (!sessionID) return
    void import("@/session/codo-goal-dialog").then((x) => {
      dialog.show(() => (
        <x.DialogCodoGoal sessionID={sessionID} objective={goal()?.objective} onClose={() => dialog.close()} />
      ))
    })
  }

  const openHistory = () => {
    const sessionID = props.sessionID()
    if (!sessionID) return
    void import("@/session/codo-history-dialog").then((x) => {
      dialog.show(() => <x.DialogCodoHistory sessionID={sessionID} directory={props.directory()} />)
    })
  }

  // The change set the review panel shows, read the way that panel reads it (the working-tree diff, untracked
  // folders folded into one row each), refreshed when the goal or judge moves and on a slow timer while the deck is
  // visible. Counting `vcs.status` instead put a different number on screen than the panel beside it.
  const refresh = () => {
    const directory = props.directory()
    if (!directory) return
    void Promise.all([
      sdk.api.vcs.diff({ location: { directory }, mode: "working", untracked: "folders" }),
      // The base is null outside a repository and before the first commit, which is the only signal the server
      // gives; the diff alone cannot tell an empty folder from a clean one.
      sdk.api.vcs.base({ location: { directory } }).catch(() => undefined),
    ]).then(
      ([r, base]) => {
        const rows = ((r.data ?? []) as ReviewDiffRow[])
          .filter((row) => typeof row.file === "string" && !row.more)
          .map(({ file, additions, deletions, status }) => ({ file, additions, deletions, status }))
        setChanges(rows)
        setNoHistory(rows.length === 0 && (base === undefined || base.data === null))
      },
      () => undefined,
    )
  }
  createEffect(on([props.directory, goal, judge], refresh))
  const timer = setInterval(() => !document.hidden && refresh(), 6000)
  onCleanup(() => clearInterval(timer))


  // The deck can be folded away. The choice is the user's, kept in local storage so it survives a reload and a new
  // session, and expanded is the default for anyone who has never touched it.
  const DECK_KEY = "codo.deck.open"
  const readDeck = () => {
    try {
      return window.localStorage.getItem(DECK_KEY) !== "false"
    } catch {
      return true
    }
  }
  const [deckOpen, setDeckOpen] = createSignal(readDeck())
  const toggleDeck = () => {
    const next = !deckOpen()
    setDeckOpen(next)
    try {
      window.localStorage.setItem(DECK_KEY, String(next))
    } catch {
      // A blocked storage API only costs the memory of the choice, not the behaviour.
    }
  }
  // Folded, the deck still has to say what it was signalling: a met goal or pending changes show as a marker on the
  // control itself, so nothing needs expanding to notice them.
  const deckMarker = () => {
    if (met()) return "Goal met"
    if (changes().length > 0) return `${changes().length} changed file${changes().length === 1 ? "" : "s"}`
    return undefined
  }

  // The card is narrow, so a name loses characters, never its extension: the path gives way first, then the middle
  // of the name, keeping its last characters (extension included) so a row still says which file it is.
  // The narrow row keeps the file's own name and lets the card wrap it: a middle ellipsis in the middle of a
  // filename is the one thing that makes a changed-file list unreadable.
  const fileLabel = (file: string) => file.split("/").pop() ?? file

  const added = () => changes().reduce((n, f) => n + f.additions, 0)
  const removed = () => changes().reduce((n, f) => n + f.deletions, 0)

  return (
    <Show when={props.sessionID()}>
      <Show when={confetti()} keyed>
        {() => <CodoConfetti onDone={() => setConfetti(0)} />}
      </Show>
      <div data-component="codo-stack" data-deck-open={deckOpen() ? "" : undefined}>
      <div data-component="codo-deck-toggle-row">
        <button
          type="button"
          data-slot="deck-toggle"
          data-marker={deckOpen() ? undefined : (deckMarker() ? "" : undefined)}
          aria-expanded={deckOpen()}
          aria-label={deckOpen() ? "Hide the goal, changes and tools cards" : "Show the goal, changes and tools cards"}
          title={deckOpen() ? "Hide cards" : (deckMarker() ?? "Show cards")}
          onClick={toggleDeck}
        >
          <span data-slot="deck-toggle-label">{deckOpen() ? "cards" : (deckMarker() ?? "cards")}</span>
          <Icon name="chevron-down" class="size-3.5" data-flip={deckOpen() ? undefined : ""} />
        </button>
      </div>
      <div data-component="codo-deck" data-collapsed={deckOpen() ? undefined : ""}>
        <section
          data-card="goal"
          data-met={met() ? "" : undefined}
          role="button"
          tabindex="0"
          aria-label="Open the goal dialog"
          onClick={openGoal}
          onKeyDown={(event) => {
            if (event.key !== "Enter" && event.key !== " ") return
            event.preventDefault()
            openGoal()
          }}
        >
          <header>
            <span data-slot="title"><span data-slot="glyph" data-card="goal">◎</span>Goal</span>
            <Show when={goal()}>{(g) => <span data-slot="chip" data-status={g().status}>{goalLabel(t, g())}</span>}</Show>
          </header>
          <Show
            when={goal() || judge()}
            fallback={<p data-slot="muted">No goal yet. Set one with /goal.</p>}
          >
            <Show when={goal()}>{(g) => <p data-slot="text" title={g().objective}>{g().objective}</p>}</Show>
            <Show when={judge()}>
              {(j) => (
                <button
                  type="button"
                  data-slot="judge"
                  onClick={(event) => {
                    // The card itself opens the goal dialog; the judge row keeps its own history dialog.
                    event.stopPropagation()
                    openHistory()
                  }}
                  aria-label={t("codo.history.open")}
                >
                  <span class={judgeStatusClass(j())}>{judgeLabel(t, j())}</span>
                  <span data-slot="muted">{j().condition}</span>
                </button>
              )}
            </Show>
          </Show>
        </section>

        <section data-card="changes">
          <header>
            <span data-slot="title">
              <span data-slot="glyph" data-card="changes" aria-hidden="true">
                <span data-mark="plus">+</span>
                <span data-mark="minus">−</span>
              </span>
              Changes
            </span>
            <Show when={changes().length > 0}>
              <span data-slot="diffstat">
                <b data-add>+{added()}</b> <b data-del>−{removed()}</b>
              </span>
            </Show>
          </header>
          <Show
            when={changes().length > 0}
            fallback={
              <p data-slot="muted">
                {noHistory()
                  ? "Nothing to compare: this folder is not a git repository, or has no commits yet."
                  : "No changes in the working tree"}
              </p>
            }
          >
            <ul data-slot="files" data-expanded={showAll() ? "" : undefined}>
              <For each={showAll() ? changes() : changes().slice(0, 3)}>
                {(f) => (
                  <li title={f.file}>
                    {/* A folded untracked folder is listed so the card counts what the panel counts, but the panel's
                        tree is where folders are opened: a click here would have nowhere to land. */}
                    <Show
                      when={!f.file.endsWith("/")}
                      fallback={
                        <span data-slot="file" data-folder-row>
                          <span data-slot="file-name">{f.file}</span>
                          <span data-slot="file-name-narrow">{fileLabel(f.file)}</span>
                          <span data-slot="file-stat">
                            <b data-folder>folder</b>
                          </span>
                        </span>
                      }
                    >
                      <button type="button" data-slot="file" onClick={() => openFile(f.file)} title={f.file}>
                        <span data-slot="file-name">{f.file}</span>
                        <span data-slot="file-name-narrow">{fileLabel(f.file)}</span>
                        <span data-slot="file-stat">
                          <b data-add>+{f.additions}</b> <b data-del>−{f.deletions}</b>
                        </span>
                      </button>
                    </Show>
                  </li>
                )}
              </For>
            </ul>
            <Show when={changes().length > 3}>
              <button
                type="button"
                data-slot="more"
                aria-expanded={showAll()}
                onClick={() => setShowAll((open) => !open)}
              >
                {showAll() ? "Show less" : `+${changes().length - 3} more`}
              </button>
            </Show>
          </Show>
        </section>

        <section data-card="tools">
          <header>
            <span data-slot="title"><span data-slot="glyph" data-card="tools">⌘</span>Tools</span>
          </header>
          <button type="button" data-slot="row" onClick={status.openMcp}>
            <span data-slot="dot" data-warn={status.mcpWarn() ? "" : undefined} />
            <span>{status.mcpServers().length} MCP</span>
            {/* The terminal names the servers that failed or need a sign-in, in red; a server that is down costs him
                time, so the count is here rather than only inside the dialog. */}
            <Show when={status.mcpFailed() > 0}>
              <span data-slot="mcp-failed" title="MCP servers that failed or need a sign-in">
                {status.mcpFailed()} failed
              </span>
            </Show>
            <Icon name="chevron-right" class="ms-auto size-3.5 text-v2-icon-icon-muted" />
          </button>
          <div data-slot="row" title={status.lsp().disabled ? "Language servers are disabled" : "Language servers configured"}>
            <span data-slot="dot" data-warn={status.lsp().disabled ? "" : undefined} />
            <span>{status.lsp().disabled ? "LSP disabled" : `${status.lsp().servers.length} LSP`}</span>
          </div>
          {/* The permission switches sit in the prompt's title bar, where they get used; this card keeps the readout. */}
        </section>
      </div>
      </div>
    </Show>
  )
}
