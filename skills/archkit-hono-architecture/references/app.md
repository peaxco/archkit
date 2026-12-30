# The app around the domains

## Files

| File                        | Does                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------ |
| `src/server.ts`             | Starts: reads `env`, makes `services` and passes them on                                   |
| `src/app/createServices.ts` | Makes what actions get: the logger, and the database or an upstream client                 |
| `src/app/createApp.ts`      | Middleware in order: request ID, log, CORS, errors, health, domains                        |
| `src/app/mountRoutes.ts`    | Joins each domain's `routes/index.ts`                                                      |
| `src/app/handleError.ts`    | The only place that turns an error into a response                                         |
| `src/lib/validation`        | `validate('json', schema)`, also for forms, headers and cookies: 422 with the wrong fields |

`createApp` gets everything it needs as arguments, so a test starts the real app with another database.

## Who is calling

A new project has no sign-in. Where it goes when you add one, with any tool, is in "Permissions" in `SKILL.md`. A public
endpoint, such as a webhook, goes above the sign-in middleware and proves its sender in its own way (a signature).

## The web app

Browsers let only `WEB_ORIGIN` read our answers. It starts with `https://`, or `http://` on your own machine. Set it for each place you deploy to. It isn't a permission check: other programs
ignore it. If the caller is recognised by a cookie, make that cookie `SameSite` and add Hono's `csrf()` next to `cors()`.

## A route

```ts
const params = z.object({ id: z.uuid() })
const body = z.object({ email: z.email() })

export const changeEmailRoute = new Hono<AppEnv>().put(
	'/:id/email',
	validate('param', params),
	validate('json', body),
	async c => {
		const input = { ...c.req.valid('param'), ...c.req.valid('json') }
		return c.json(await changeEmail(c.get('services'), input))
	},
)
```

Return only what the client needs. If the domain object has private fields, parse it with an answer schema first.

## Logging

pino, one JSON object per line. Use `services.log`: it already has the request ID.

- `log.info({ invoiceId }, 'invoice sent')`: data in fields, and a fixed text that can be searched for.
- `info` for what happened, `warn` for a refused request, `error` for what a person must look at.
- Log an error as a field, with a text: `log.error({ err: error }, 'invoice not sent')`. The values of a failed query are then left out.
  `error.message` or its `detail` in a field or text of your own would bring them back.
- Secrets are removed by how their name ends (`password`, `access_token`, `clientSecret`, ...), at any depth, and from the
  addresses in a text. The list is in `isSecretName.ts`; add new endings there. Don't log whole bodies or users.

## Following a request

Each request gets an ID in `createApp`. It is in every line that `services.log` writes during the request, and in the
`X-Request-Id` header of the answer, so a person who reports an error can give it and you find every line of that request.
The web app shows it next to an error the person can't fix.

- The caller's ID goes into the logger where the caller is found (see "Permissions" in `SKILL.md`), so a line says who
  without saying their email or name.
- A job logs its job ID, and the request ID of the request that saved it if the payload carries one.
- Tracing, when a project needs it, starts in a middleware that is first in `createApp`, before the request log, and its
  trace ID goes into the logger as the request ID does. Database and HTTP clients are traced where `createServices` makes
  them. Actions don't change for it.
- What a log line can't answer, a metric can: count refusals and given-up jobs rather than reading for them.

## Runtimes: Node, Cloudflare Workers, Vercel

`@/` means `src/`, from `paths` in `tsconfig.json`. Vite, Vitest and Wrangler read it; Node doesn't, so the Node scripts
load `src/resolveAliases.ts` first with `node --import`.

`archkit.json` says which one. Only `server.ts` and `env.ts` differ, and with a database `src/db/connect.ts`; on Cloudflare
with a database, `src/app/createServices.ts` too.

On Vercel: functions run on Node.js with Fluid compute, which sends many requests to one instance. `server.ts` builds the
app on the first request and keeps it. With a database, `connect.ts` passes the pool to `attachDatabasePool`, so Vercel
closes idle connections before it suspends an instance. `yarn build` bundles the app into `dist/`, which `vercel.json`
points to: Vercel's own TypeScript step can't follow `@/...ts` imports. There's no `dev` script: after `vercel login`
and `vercel link`, serve it with `yarn build && yarn vercel dev`. Vercel's Edge runtime is deprecated, so don't use it.

On Workers: nothing is shared between requests, so connect per request; `createServices` also returns `close`, which
`server.ts` calls in `waitUntil` after the answer. Other work after the answer goes in `ctx.waitUntil` too, and is lost if
it fails, so what matters is a job. There are no Node APIs unless `nodejs_compat` has them. Queues, two Workers and
Hyperdrive are in `cloudflare.md`.

## Another service

Only `src/lib` calls other services: `archkit verify` reports a `fetch` anywhere else, except in `src/testing`. Each service has a client
of its own, such as `src/lib/mailer`:

- `createServices` makes it, `Services` names it, and an action calls it. A test then passes another one.
- Give each call a time limit, such as `signal: AbortSignal.timeout(5000)`. Without one, a slow service keeps your caller waiting too.
- Parse every answer with a schema, as with any outside data.

## Another service

Only `src/lib` calls other services: `archkit verify` reports a `fetch` anywhere else, except in `src/testing`. Each service has a client
of its own, such as `src/lib/mailer`:

- `createServices` makes it, `Services` names it, and an action calls it. A test then passes another one.
- Give each call a time limit, such as `signal: AbortSignal.timeout(5000)`. Without one, a slow service keeps your caller waiting too.
- Parse every answer with a schema, as with any outside data.

## Without a database

`"database": false` in `archkit.json`: the service keeps no state. Domains have no `models/`; an action gets its data from
another service, as above. `archkit init --database` starts a backend with Postgres.
