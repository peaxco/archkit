# Database: tables, migrations, transactions, side effects

Postgres with Drizzle, always. A client library that talks to the database its own way goes around our types and
transactions, so it is used for what Drizzle can't do (such as auth or storage), in `src/lib/<name>`, and never for tables.

## Tables

One table per file, `models/<name>Table.ts`, so drizzle-kit finds it.

- A union in TypeScript is a `status` column plus nullable columns. The row type allows combinations that can't be, so a
  model parses each row with the domain's schema before returning it, and a save function takes the whole domain object.
- `text({ enum: [...] })` instead of a Postgres enum: adding a value then needs no migration.
- Time is `timestamp({ withTimezone: true })`.

## Queries

Only models query. Everywhere else, also in `src/db`, `db` is only passed on, because a query in a route or a util skips the action, with its rules and any permission check.
The same goes for the driver under Drizzle: don't export the `postgres` client from `src/db`.

Every model function takes `db: Db` first. That can be a connection or a transaction, so the function works in both. One
function, one query, named after what it returns: `findUser` gives null when there is none, `lockUser` also locks the row.

## Migrations

1. Change the table and run `yarn db:generate --name <what_changes>`.
   After a rename, Drizzle asks in the terminal whether the column is new. Without a terminal it writes nothing, so ask
   the person to run the command and answer. Or rename in steps: add the new column, move the data, drop the old one.
2. Read the SQL. Drizzle sometimes deletes and adds a column where you meant to rename it.
3. `yarn archkit verify` runs `squawk`, which finds statements that lock a table or break the running version.

A migration on the main branch may have run in production, so it never changes again: add a new one.

Remove a column in two releases: first stop using it, then drop it. While deploying, the old version still runs.

**A foreign key to another domain's table** can't be in the Drizzle table, because that needs an import from inside the other
domain. Write it in SQL: `yarn drizzle-kit generate --custom --name session_belongs_to_user`. Add it as `NOT VALID` and
validate it in a second migration, as in `${CLAUDE_PLUGIN_ROOT}/examples/backend/drizzle`.

Give the role that runs migrations a `lock_timeout`, so that a waiting migration can't stop the whole site.

## Transactions

Only actions open them. Throwing rolls everything back.

- Read, decide and write in the same transaction, and lock what you read if you are about to change it.
- Pass `tx` on to everything inside, and `{ ...services, db: tx }` where services are expected. A call that still uses
  `services.db` runs outside the transaction. `archkit verify` finds it, but only in a function written inside
  `db.transaction(…)`, not in one that is defined elsewhere and named there.
- Keep them short: no HTTP calls, no waiting. `archkit verify` finds `fetch`, and a function that is defined in a file with one.

## Emails and other calls to the outside

They can't be rolled back, so they never happen inside a transaction. Ask what happens when one gets lost:

| If it gets lost                       | Do this                                                              |
| ------------------------------------- | -------------------------------------------------------------------- |
| Annoying at most (a notification)     | Call it after the commit. Log a failure and carry on                 |
| Somebody loses money, access or trust | Save a job in the same transaction. A worker does it and tries again |

The second is the outbox, as in `${CLAUDE_PLUGIN_ROOT}/examples/backend/src/domains/job`. Copy all of it, because each part prevents a real outage:

- `claimJob` counts the try and hides the job for a while. So one that always fails doesn't stop the others.
- The handler runs outside any transaction, so a slow mail server holds no locks.
- After `MAX_ATTEMPTS` an `error` is logged and the job stays in the table as `givenUp`, also when the process died during the last
  try. A person has to look at it.
- A job is deleted only after it worked, so it can run twice. Its handler must be safe to repeat: pass an idempotency key, or
  check whether it's done already.

Nothing calls `runNextJob` by itself: how to run it on each runtime is in
`${CLAUDE_PLUGIN_ROOT}/skills/archkit-hono-architecture/references/jobs.md`. Say so if the project has no worker yet.

## Testing

`createTestServices()` gives an empty, migrated Postgres (PGlite) in a few milliseconds, so tests run real SQL. Never fake it.

PGlite has one connection. It can't show two requests waiting for each other, and some extensions are missing. When that
matters, say so instead of writing a test that only looks as if it checks it.
