import { describe, expect, test } from "bun:test"
import { SqliteClient } from "@effect/sql-sqlite-bun"
import { EffectDrizzleSqlite } from "@opencode/core/database/drizzle"
import { Database } from "@opencode/core/database/database"
import { DatabaseMigration } from "@opencode/core/database/migration"
import { V1Migration } from "@opencode/core/database/v1-migration"
import { Global } from "@opencode/util/global"
import { Effect, Scope } from "effect"
import type { SqlClient } from "effect/sql/SqlClient"
import { sql } from "drizzle-orm"
import { createHash } from "node:crypto"
import { existsSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { tmpdir } from "./fixture/tmpdir"

const makeDb = EffectDrizzleSqlite.makeWithDefaults()

const run = <A, E>(effect: Effect.Effect<A, E, SqlClient | Scope.Scope | Global.Service>) =>
  Effect.runPromise(
    Effect.scoped(
      effect.pipe(
        Effect.provideService(Global.Service, Global.make({ data: path.join(process.cwd(), ".test-data") })),
        Effect.provide(SqliteClient.layer({ filename: ":memory:", disableWAL: true })),
      ),
    ),
  )

const database = <A, E>(
  effect: Effect.Effect<A, E, Database.Service | Global.Service | Scope.Scope>,
) =>
  run(
    Effect.gen(function* () {
      const db = yield* makeDb
      yield* DatabaseMigration.apply(db)
      return yield* effect.pipe(
        Effect.provideService(Database.Service, { db }),
      )
    }),
  )

const digest = (filename: string) => createHash("sha256").update(readFileSync(filename)).digest("hex")

// A database written by the previous engine: session, message and part tables.
const V1_SCHEMA = `
    CREATE TABLE session (
      id text PRIMARY KEY, project_id text NOT NULL, workspace_id text, parent_id text, slug text NOT NULL,
      directory text NOT NULL, path text, title text NOT NULL, version text NOT NULL, share_url text,
      summary_additions integer, summary_deletions integer, summary_files integer, summary_diffs text, metadata text,
      cost real DEFAULT 0 NOT NULL, tokens_input integer DEFAULT 0 NOT NULL, tokens_output integer DEFAULT 0 NOT NULL,
      tokens_reasoning integer DEFAULT 0 NOT NULL, tokens_cache_read integer DEFAULT 0 NOT NULL,
      tokens_cache_write integer DEFAULT 0 NOT NULL, revert text, permission text, agent text, model text,
      time_created integer NOT NULL, time_updated integer NOT NULL, time_compacting integer, time_archived integer
    );
    CREATE TABLE message (
      id text PRIMARY KEY, session_id text NOT NULL, time_created integer NOT NULL, time_updated integer NOT NULL,
      data text NOT NULL
    );
    CREATE TABLE part (
      id text PRIMARY KEY, message_id text NOT NULL, session_id text NOT NULL, time_created integer NOT NULL,
      time_updated integer NOT NULL, data text NOT NULL
    );
    INSERT INTO session (id, project_id, slug, directory, title, version, time_created, time_updated) VALUES
      ('ses_old_one', 'prj_old', 'old-one', '/tmp/old', 'Old one', '1', 10, 20),
      ('ses_old_two', 'prj_old', 'old-two', '/tmp/old', 'Old two', '1', 11, 21);
  `

function writeV1(filename: string) {
  const sqlite = require("bun:sqlite") as typeof import("bun:sqlite")
  const source = new sqlite.Database(filename)
  source.run(V1_SCHEMA)
  source.close()
}

// A database written by the newer engine: project, session and session_message tables.
function writeV2(filename: string) {
  const sqlite = require("bun:sqlite") as typeof import("bun:sqlite")
  const source = new sqlite.Database(filename)
  source.run(`
    CREATE TABLE project (
      id text PRIMARY KEY, worktree text NOT NULL, vcs text, name text, icon_url text, icon_url_override text,
      icon_color text, time_created integer NOT NULL, time_updated integer NOT NULL, time_initialized integer,
      sandboxes text NOT NULL, commands text
    );
    CREATE TABLE session (
      id text PRIMARY KEY, project_id text NOT NULL, workspace_id text, parent_id text, fork_session_id text,
      fork_boundary text, slug text NOT NULL, directory text NOT NULL, path text, title text, version text NOT NULL,
      share_url text, summary_additions integer, summary_deletions integer, summary_files integer, summary_diffs text,
      metadata text, cost real DEFAULT 0 NOT NULL, tokens_input integer DEFAULT 0 NOT NULL,
      tokens_output integer DEFAULT 0 NOT NULL, tokens_reasoning integer DEFAULT 0 NOT NULL,
      tokens_cache_read integer DEFAULT 0 NOT NULL, tokens_cache_write integer DEFAULT 0 NOT NULL, revert text,
      permission text, agent text, model text, time_created integer NOT NULL, time_updated integer NOT NULL,
      time_compacting integer, time_archived integer, time_suspended integer
    );
    CREATE TABLE session_message (
      id text PRIMARY KEY, session_id text NOT NULL, type text NOT NULL, seq integer NOT NULL,
      time_created integer NOT NULL, time_updated integer NOT NULL, data text NOT NULL
    );
    INSERT INTO project VALUES ('prj_new', '/tmp/new', 'git', 'New', NULL, NULL, NULL, 1, 2, NULL, '[]', NULL);
    INSERT INTO session (id, project_id, slug, directory, title, version, time_created, time_updated) VALUES
      ('ses_new_one', 'prj_new', 'new-one', '/tmp/new', 'New one', '2', 30, 40);
    INSERT INTO session_message VALUES
      ('msg_new_one', 'ses_new_one', 'user', 0, 30, 30, '{"text":"hello from the newer engine","time":{"created":30}}');
  `)
  source.close()
}

describe("explicit import from another install", () => {
  test("takes the sessions of a previous-engine database, tags them, and is idempotent", async () => {
    await using tmp = await tmpdir()
    const filename = path.join(tmp.path, "opencode.db")
    writeV1(filename)
    const before = digest(filename)

    await database(
      Effect.gen(function* () {
        const { db } = yield* Database.Service
        const first = yield* V1Migration.importExternal(filename)
        expect(first).toMatchObject({ status: "ok", imported: 2, present: 0, unreadable: [] })
        expect(digest(filename)).toBe(before)

        const rows = yield* db.all<{ id: string; metadata: string | null }>(
          sql`SELECT id, metadata FROM session_v2 ORDER BY id`,
        )
        expect(rows.map((row) => row.id)).toEqual(["ses_old_one", "ses_old_two"])
        expect(rows.every((row) => row.metadata?.includes('"importedFrom":"opencode"'))).toBe(true)

        const second = yield* V1Migration.importExternal(filename)
        expect(second).toMatchObject({ status: "ok", imported: 0, present: 2, unreadable: [] })
        expect(yield* db.get<{ value: number }>(sql`SELECT COUNT(*) AS value FROM session_v2`)).toEqual({ value: 2 })
      }),
    )
  })

  test("takes the sessions of a newer-engine database and leaves it untouched", async () => {
    await using tmp = await tmpdir()
    const filename = path.join(tmp.path, "opencode-next.db")
    writeV2(filename)
    const before = digest(filename)

    await database(
      Effect.gen(function* () {
        const { db } = yield* Database.Service
        const first = yield* V1Migration.importExternal(filename)
        expect(first).toMatchObject({ status: "ok", imported: 1, present: 0 })
        expect(digest(filename)).toBe(before)
        expect(yield* db.get<{ title: string }>(sql`SELECT title FROM session_v2 WHERE id = 'ses_new_one'`)).toEqual({
          title: "New one",
        })
        const second = yield* V1Migration.importExternal(filename)
        expect(second).toMatchObject({ status: "ok", imported: 0, present: 1 })
      }),
    )
  })

  // An install that is still open keeps recent commits in its write-ahead log. The import must see them, take each
  // one exactly once, and leave the live database exactly as it found it.
  test("takes a commit still in the write-ahead log, exactly once, without touching the source", async () => {
    await using tmp = await tmpdir()
    const filename = path.join(tmp.path, "live-opencode.db")
    const sqlite = require("bun:sqlite") as typeof import("bun:sqlite")
    const live = new sqlite.Database(filename)
    live.run("PRAGMA journal_mode = WAL")
    live.run(V1_SCHEMA)
    // Everything written so far goes into the main file, so the rows below are the only thing the log holds.
    live.run("PRAGMA wal_checkpoint(TRUNCATE)")
    live.run(
      `INSERT INTO message VALUES ('msg_in_log', 'ses_old_one', 12, 12,
        '{"role":"user","time":{"created":12},"agent":"build","model":{"providerID":"opencode","modelID":"big-pickle"}}')`,
    )
    live.run(
      `INSERT INTO part VALUES ('prt_in_log', 'msg_in_log', 'ses_old_one', 12, 12,
        '{"type":"text","text":"still in the log","time":{"start":12}}')`,
    )
    const log = `${filename}-wal`
    expect(existsSync(log)).toBe(true)
    expect(statSync(log).size).toBeGreaterThan(0)
    const before = { main: digest(filename), log: digest(log) }

    try {
      await database(
        Effect.gen(function* () {
          const { db } = yield* Database.Service
          const first = yield* V1Migration.importExternal(filename)
          expect(first).toMatchObject({ status: "ok", imported: 2, present: 0, unreadable: [] })

          const imported = yield* db.all<{ data: string }>(
            sql`SELECT data FROM session_message WHERE session_id = 'ses_old_one'`,
          )
          expect(imported.some((row) => row.data.includes("still in the log"))).toBe(true)

          // The live install is untouched: same main file, same log, byte for byte.
          expect(digest(filename)).toBe(before.main)
          expect(digest(log)).toBe(before.log)

          const second = yield* V1Migration.importExternal(filename)
          expect(second).toMatchObject({ status: "ok", imported: 0, present: 2, unreadable: [] })
          const again = yield* db.all<{ data: string }>(
            sql`SELECT data FROM session_message WHERE session_id = 'ses_old_one'`,
          )
          expect(again.filter((row) => row.data.includes("still in the log"))).toHaveLength(1)
        }),
      )
    } finally {
      live.close()
    }

    // And the source still holds what it held: both sessions and the message that was in its log.
    const after = new sqlite.Database(filename, { readonly: true })
    expect(after.query("SELECT COUNT(*) AS n FROM session").get()).toEqual({ n: 2 })
    expect(after.query("SELECT COUNT(*) AS n FROM message").get()).toEqual({ n: 1 })
    after.close()
  })

  test("says so when there is no database at the path", async () => {
    await using tmp = await tmpdir()
    await database(
      Effect.gen(function* () {
        expect(yield* V1Migration.importExternal(path.join(tmp.path, "absent.db"))).toMatchObject({
          status: "missing",
          imported: 0,
          present: 0,
        })
      }),
    )
  })
})
