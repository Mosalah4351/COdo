import { Effect } from "effect"
import fs from "fs"

// Small Effect wrappers over node fs: the shape the scope gate and baseline loader expect.
export interface SafeFs {
  existsSafe(path: string): Effect.Effect<boolean>
  readFileStringSafe(path: string): Effect.Effect<string | undefined>
}
export const safeFs: SafeFs = {
  existsSafe: (path) => Effect.sync(() => fs.existsSync(path)),
  readFileStringSafe: (path) =>
    Effect.sync(() => {
      try {
        return fs.readFileSync(path, "utf8")
      } catch {
        return undefined
      }
    }),
}
