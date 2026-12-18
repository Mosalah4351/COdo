/** @jsxImportSource @opentui/solid */
import { useKeyboard, useTerminalDimensions } from "@opentui/solid"
import { createMemo, createSignal, For, Show } from "solid-js"
import { DialogBleed, DialogHeader, DialogLayout, useDialog } from "../../ui/dialog"
import { useTheme } from "../../context/theme"

export type ChangeRow = {
  readonly file?: string
  readonly path?: string
  readonly additions?: number
  readonly deletions?: number
  readonly patch?: string
}

/**
 * The full change list, opened from the CHANGES box. The box is a summary of the first two files; this is every
 * file and its lines. Paths are shortened with the middle elided so the file name survives a narrow terminal, and
 * the header names the file in view, so a long path never hides which file is being read.
 */
export function DialogChanges(props: {
  rows: ReadonlyArray<ChangeRow>
  root: string
  shorten: (path: string) => string
}) {
  const dialog = useDialog()
  const theme = useTheme().surface("dialog")
  const overlay = useTheme()
  const dimensions = useTerminalDimensions()
  dialog.setSize("large")
  dialog.setCentered(true)

  const rows = createMemo(() => props.rows)
  const [active, setActive] = createSignal(0)
  const index = () => Math.min(active(), Math.max(0, rows().length - 1))
  const current = createMemo(() => rows()[index()])
  const path = (row: ChangeRow | undefined) => row?.file ?? row?.path ?? ""
  const patch = createMemo(() => (current()?.patch ?? "").trimEnd())
  const lines = createMemo(() => (patch().length > 0 ? patch().split("\n") : []))
  const height = createMemo(() => Math.max(4, Math.min(lines().length || rows().length, dimensions().height - 10)))

  const move = (delta: number) => {
    if (rows().length === 0) return
    setActive(Math.min(Math.max(index() + delta, 0), rows().length - 1))
  }

  useKeyboard((evt) => {
    // Escape needs no handling here: the dialog closes on escape.
    if (evt.name !== "left" && evt.name !== "right") return
    evt.preventDefault()
    evt.stopPropagation()
    move(evt.name === "left" ? -1 : 1)
  })

  const lineColor = (line: string) => {
    if (line.startsWith("+++") || line.startsWith("---")) return theme.text.muted
    if (line.startsWith("@@")) return theme.diff.text.hunkHeader
    if (line.startsWith("+")) return theme.diff.text.added
    if (line.startsWith("-")) return theme.diff.text.removed
    if (line.startsWith("diff --git") || line.startsWith("index ")) return theme.text.muted
    return theme.text.base
  }

  return (
    <DialogLayout
      header={
        <DialogHeader title="Changes">
          <text fg={theme.text.base} wrapMode="none" flexShrink={1}>
            {current() ? props.shorten(path(current())) : "nothing changed yet"}
            <Show when={(current()?.additions ?? 0) > 0}>
              <span style={{ fg: theme.diff.text.added }}> +{current()?.additions}</span>
            </Show>
            <Show when={(current()?.deletions ?? 0) > 0}>
              <span style={{ fg: theme.diff.text.removed }}> -{current()?.deletions}</span>
            </Show>
          </text>
        </DialogHeader>
      }
    >
      <box gap={1} flexDirection="column">
        <text fg={theme.text.muted} wrapMode="none">
          {rows().length} file{rows().length === 1 ? "" : "s"}
          <Show when={rows().length > 1}>
            {" · "}
            {index() + 1}/{rows().length}
          </Show>
          <Show when={rows().length === 0}> · nothing changed yet</Show>
        </text>
        <DialogBleed>
          <scrollbox
            height={height()}
            focused={true}
            backgroundColor={overlay.background.raised.high}
            verticalScrollbarOptions={{ visible: true }}
          >
            <Show
              when={lines().length > 0}
              fallback={
                <box flexDirection="column">
                  <Show when={rows().length === 0}>
                    <text fg={theme.text.muted} wrapMode="none">
                      No file has changed in this session yet.
                    </text>
                  </Show>
                  <For each={rows()}>
                    {(row, i) => (
                      <text fg={i() === index() ? theme.text.base : theme.text.muted} wrapMode="none">
                        {i() === index() ? "▸ " : "  "}
                        {props.shorten(path(row))}
                        <Show when={(row.additions ?? 0) > 0}>
                          <span style={{ fg: theme.diff.text.added }}> +{row.additions}</span>
                        </Show>
                        <Show when={(row.deletions ?? 0) > 0}>
                          <span style={{ fg: theme.diff.text.removed }}> -{row.deletions}</span>
                        </Show>
                      </text>
                    )}
                  </For>
                  <Show when={rows().length > 0}>
                    <text fg={theme.text.muted} wrapMode="none">
                      No line diff for this file yet.
                    </text>
                  </Show>
                </box>
              }
            >
              <box flexDirection="column">
                <For each={lines()}>{(line) => <text fg={lineColor(line)} wrapMode="none">{line || " "}</text>}</For>
              </box>
            </Show>
          </scrollbox>
        </DialogBleed>
        <text fg={theme.text.muted} wrapMode="none">
          esc closes
          <Show when={rows().length > 1}> · ←/→ next file</Show>
        </text>
      </box>
    </DialogLayout>
  )
}
