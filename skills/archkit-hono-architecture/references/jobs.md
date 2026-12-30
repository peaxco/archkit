# Running jobs

A job is saved in the transaction that needs it (the outbox in `database.md`). Something must then call `runNextJob` over
and over: nothing does by itself. What calls it depends on the runtime. In every case:

- Call it until it answers `idle`, then wait. One call does one job.
- Give the loop a time budget below the platform's limit, and stop between jobs, never inside one.
- `runNextJob` takes the handlers: one function per job kind, which does the work and must be safe to repeat.
- A job calls actions as a caller of its own, named after it (see "Permissions" in `SKILL.md`), never as the user it is
  about.
- Log each `givenUp` job as an `error`: a person must look at it.

## Node

A second process, started from its own file such as `src/worker.ts`, with the same `createServices`. It loops: run jobs
until `idle`, sleep a few seconds, again. It stops on `SIGTERM` after the job it is doing. Run one worker or several:
`claimJob` hands each job to one of them.

## Cloudflare Workers

A Cron Trigger in `wrangler.jsonc` (such as every minute) and a `scheduled` handler next to `fetch` in `server.ts`, which
runs jobs until `idle` or until its time budget is used. For work that must start at once, Cloudflare Queues send it
without waiting for the next minute; the job table stays the record of what must happen. Each queue needs a second one in
`dead_letter_queue`, with a consumer that logs an error: without it, a message that keeps failing is deleted.
`archkit verify` reports a queue that has none.

## Vercel

A Vercel Cron Job in `vercel.json` calls a route of its own, such as `/jobs/run`, which runs jobs within the function's
`maxDuration`. Set `CRON_SECRET`: Vercel then sends it as a bearer token, and the route refuses every other caller with
`UNAUTHENTICATED`. Put the route above the sign-in middleware, as for a webhook.

## Testing

Test each handler as an action. Test the loop with `runNextJob` and handlers that fail, as
`${CLAUDE_PLUGIN_ROOT}/examples/backend/src/domains/user/actions/__tests__/disableUser.test.ts` does.
