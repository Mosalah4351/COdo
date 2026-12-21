// The review pane has no width of its own: it takes whatever the chat panel
// leaves behind. Instead of capping the chat panel at a fraction of the window
// (which forces the review pane to grow with the monitor), reserve a fixed
// minimum for the review pane and let the chat panel take everything else.
// Until the user drags the divider, the default width keeps roomier minimums
// (wider still for split diffs); a drag can take either side down to the hard
// minimum. The chat minimum leaves the session header room for its title beside
// its controls, macOS traffic lights included.
export const SESSION_PANEL_WIDTH_MIN = 400

export const SIDE_PANE_WIDTH_MIN = 320

const SESSION_PANEL_WIDTH_FIT = 450

// The deck's three cards read as cards at this chat width: below it the card row drops to ~130px each and file names
// hyphen-wrap across three lines. The chat keeps this width before the review pane keeps its floor, and the sessions
// pane gives up its column before the chat goes under it.
export const SESSION_CHAT_WIDTH_READABLE = 540

export function fitsSidePane(rowWidth: number) {
  return rowWidth >= SESSION_PANEL_WIDTH_FIT + SIDE_PANE_WIDTH_MIN + 8
}

const REVIEW_PANE_WIDTH_FIT = 480

const REVIEW_PANE_WIDTH_FIT_SPLIT = 800

// The review pane below this width stops being readable: its file list keeps a column of its own and the diff that is
// left wraps into single-character fragments. Measured on the review panel with a diff on screen: readable at 450,
// fragmented at 440. The chat panel gives way down to its own minimum before the pane goes below it.
export const REVIEW_PANE_WIDTH_FLOOR = 450

function reviewPaneReserve(input: { split: boolean; resized: boolean }) {
  if (input.resized) return SIDE_PANE_WIDTH_MIN

  return input.split ? REVIEW_PANE_WIDTH_FIT_SPLIT : REVIEW_PANE_WIDTH_FIT
}

export function sessionPanelWidthMax(input: { available: number; split: boolean; resized: boolean }) {
  const pane = reviewPaneReserve(input)
  // The chat keeps its preferred minimum, but never at the cost of the review pane's floor: on a row that cannot hold
  // both it yields to its own hard minimum first.
  const preferred = Math.max(SESSION_CHAT_WIDTH_READABLE, input.available - pane)
  const floor = input.available - REVIEW_PANE_WIDTH_FLOOR - 8

  return Math.max(SESSION_PANEL_WIDTH_MIN, Math.min(preferred, floor))
}

// The same limit in CSS, against the pane row's width less its 8px gap, so the chat panel follows the row on the frame
// it resizes, e.g. while the left sidebar moves, rather than after a ResizeObserver callback. `workbench` is the column
// the sessions pane takes, which the row's own width includes and the chat must not count as its own.
export function sessionPanelWidthCss(input: {
  width: number
  split: boolean
  resized: boolean
  workbench?: string
}) {
  const minimum = input.resized ? SESSION_PANEL_WIDTH_MIN : SESSION_CHAT_WIDTH_READABLE
  const pane = reviewPaneReserve(input)
  const taken = input.workbench ? `${input.workbench} + ` : ""

  // The outer floor raises a width stored below the minimum, e.g. dragged before it rose.
  return `max(${SESSION_PANEL_WIDTH_MIN}px, min(min(${input.width}px, 100% - (${taken}${REVIEW_PANE_WIDTH_FLOOR + 16}px)), max(${minimum}px, 100% - (${taken}${pane + 8}px))))`
}

// A panel with a side width of its own: the chat panel takes the rest of the row, keeping at least its minimum.
export function sidePanelWidthCss(side: number) {
  return `max(${SESSION_PANEL_WIDTH_MIN}px, 100% - ${Math.max(SIDE_PANE_WIDTH_MIN, side) + 8}px)`
}

// `available` is undefined until the layout row is first measured; render the
// stored width untouched until then to avoid a first-frame snap.
export function clampSessionPanelWidth(input: {
  width: number
  available: number | undefined
  split: boolean
  resized: boolean
}) {
  const width = Math.max(SESSION_PANEL_WIDTH_MIN, input.width)

  if (input.available === undefined) return width

  return Math.min(width, sessionPanelWidthMax({ ...input, available: input.available }))
}
