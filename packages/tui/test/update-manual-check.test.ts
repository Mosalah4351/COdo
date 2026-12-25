import { expect, test } from "bun:test"
import { mustAskFeed, type UpdateState } from "../src/context/update-notification"

/**
 * The six-hour cache answers the automatic surfaces, never a person who asked. These are the states /update can be
 * opened in: a settled answer from the start-of-run check is the one that must not be repeated back to him.
 */
test("a manual update asks the feed again even when a check already settled", () => {
  expect(mustAskFeed("manual", { type: "current", version: "3.1.6" })).toBe(true)
  expect(mustAskFeed("manual", { type: "available", version: "3.1.8" })).toBe(true)
  expect(mustAskFeed("manual", undefined)).toBe(true)
  expect(mustAskFeed("manual", { type: "failed", message: "boom" })).toBe(true)
})

test("a manual update does not start a second check while an install is running or finished", () => {
  const installing: UpdateState = { type: "installing", version: "3.1.8" }
  const installed: UpdateState = { type: "installed", version: "3.1.8" }
  expect(mustAskFeed("manual", installing)).toBe(false)
  expect(mustAskFeed("manual", installed)).toBe(false)
})

test("the notification surface answers from the cache instead of asking", () => {
  expect(mustAskFeed("notification", { type: "available", version: "3.1.8" })).toBe(false)
  expect(mustAskFeed("notification", { type: "current", version: "3.1.6" })).toBe(false)
})
