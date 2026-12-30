# On Cloudflare: queues, two Workers, Hyperdrive

How a Worker connects to the database and does work after its answer is under "Runtimes" in `app.md`, and how jobs run is in
`jobs.md`. Here is what goes wrong without an error.

## Failed messages of a queue

Cloudflare deletes a message for good after its last try (three by default), and nobody hears about it.

- Give each queue a second one in `dead_letter_queue`. `archkit verify` reports a queue in `wrangler.jsonc` that has none.
- Give the second one a consumer that logs each message's ID as an `error`. Without a consumer, its messages are deleted after four
  days. No script checks this one.
- A message can [arrive twice](https://developers.cloudflare.com/queues/reference/delivery-guarantees/), so its handler must be safe
  to repeat, as for a job.

```jsonc
"queues": {
	"consumers": [
		{ "queue": "work", "dead_letter_queue": "work-failed" },
		{ "queue": "work-failed" },
	],
},
```

## The same code as two Workers

Such as one Worker for your own app and one for a public API. Only one of them gets the timers and the queues:

- A queue [has one active consumer](https://developers.cloudflare.com/queues/reference/how-queues-works/). A timer runs in every
  Worker that has it. `claimJob` gives each job to one of them, but anything else in `scheduled`, such as a daily clean-up, then
  runs twice.
- An environment in `wrangler.jsonc` takes over `triggers` from the top of the file,
  [but not `queues` or `hyperdrive`](https://developers.cloudflare.com/workers/wrangler/configuration/). Write `queues` and
  `hyperdrive` under each environment that needs them.
- Give the environment without timers `"triggers": { "crons": [] }`. Leaving `triggers` out isn't enough: it takes over those from the
  top, and a deploy [keeps the timers that are already there](https://developers.cloudflare.com/workers/configuration/cron-triggers/).

## Hyperdrive

Hyperdrive keeps connections to Postgres open, so a request doesn't wait for a new one. It also
[keeps the answers of reads](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/), for 60 seconds and up to 15 more.
A write doesn't clear them: a revoked key, an ended session or a lost role can keep working for that long.

- Switch that off: `yarn wrangler hyperdrive update <id> --caching-disabled`.
- If some reads may be old, make a second configuration for those only, with a client of its own.
- The address comes from the binding, not from a variable. Give it a schema of its own in `src/env.ts`, beside `envSchema`: what is in
  `envSchema` must also be in `.env.example`. Then pass `HYPERDRIVE.connectionString` to `connect()`.
- drizzle-kit still needs `DATABASE_URL` for migrations. The Worker doesn't, so make it optional in `envSchema`.

```ts
const bindingsSchema = z.object({ HYPERDRIVE: z.object({ connectionString: z.url() }) })
```
