import { expect, test } from "bun:test"
import { clampSessionPanelWidth, fitsSidePane } from "./session-panel-width"

test("an automatic side pane needs room in the row, excluding the sidebar", () => {
  expect(fitsSidePane(820 - 240)).toBe(false)
  expect(fitsSidePane(777)).toBe(false)
  expect(fitsSidePane(778)).toBe(true)
})

test.each([
  ["keeps widths already within the limit", 800, 1700, false, false, 800],
  ["reserves the unified review pane minimum", 1600, 1700, false, false, 1220],
  ["reserves a larger minimum for split diffs", 1600, 1700, true, false, 900],
  // Regression: the old cap was 45% of the window, forcing the review pane to at least 55%.
  ["lets the chat panel take everything beyond the review pane minimum", 3440, 3440, false, false, 2960],
  // The review pane's floor comes first: with no room for both, the chat drops to its hard minimum.
  ["gives up the chat's preferred minimum before the review pane floor", 1600, 700, true, false, 400],
  ["never drops below the chat panel minimum on small windows", 1600, 0, false, false, 400],
  ["keeps the review pane floor when the row can hold both", 1600, 900, false, false, 442],
  ["skips clamping before the layout is measured", 1600, undefined, false, false, 1600],
  // A drag stops where the review pane reaches its floor rather than at the side pane's hard minimum.
  ["stops a dragged width at the review pane floor, split diffs included", 1600, 1700, true, true, 1242],
  ["keeps a dragged width below the default minimum", 420, 900, true, true, 420],
  ["never drops a dragged width below the hard chat minimum", 1600, 0, false, true, 400],
  ["raises a width dragged below the hard chat minimum before it rose", 320, 1700, false, true, 400],
])("%s", (_name, width, available, split, resized, expected) => {
  expect(clampSessionPanelWidth({ width, available, split, resized })).toBe(expected)
})
