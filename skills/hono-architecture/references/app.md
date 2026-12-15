# The app around the domains

## Files

| File                     | Does                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| `src/main.ts`            | Starts: reads `env`, connects, passes `services` and `authenticate`                        |
| `src/app/createApp.ts`   | Middleware in order: request ID, log, CORS, errors, health, sign-in, domains               |
| `src/app/mountRoutes.ts` | Joins each domain's `routes/index.ts`                                                      |
| `src/app/handleError.ts` | The only place that turns an error into a response                                         |
| `src/lib/validation`     | `validate('json', schema)`, also for forms, headers and cookies: 422 with the wrong fields |

`createApp` gets everything it needs as arguments, so a test starts the real app with another database and another actor.

## Who is calling

`authenticate(request)` returns an `Actor` or null, and null is a 401. A new project signs nobody in until you connect an
identity provider in `main.ts`. Verify the token there. Put nothing in the actor that came unverified from the request.

A public endpoint, such as a webhook, goes above the sign-in middleware in `createApp`, and proves its sender in its own way
(a signature). It calls actions as `{ kind: 'system', job: 'stripeWebhook' }`.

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
		return c.json(await changeEmail(c.get('actor'), c.get('services'), input))
	},
)
```

Return only what the client needs. If the domain object has private fields, parse it with an answer schema first.

## Logging

pino, one JSON object per line. Use `services.log`: it already has the request ID and the actor.

- `log.info({ invoiceId }, 'invoice sent')`: data in fields, and a fixed text that can be searched for.
- `info` for what happened, `warn` for a refused request, `error` for what a person must look at.
- Log an error as a field, with a text: `log.error({ err: error }, 'invoice not sent')`. The values of a failed query are then left out.
  `error.message` or its `detail` in a field or text of your own would bring them back.
- Secrets are removed by how their name ends (`password`, `access_token`, `clientSecret`, ...), at any depth, and from the
  addresses in a text. The list is in `isSecretName.ts`; add new endings there. Don't log whole bodies or users.

## Node and Cloudflare Workers

`archkit.json` says which one. Only `main.ts` and `env.ts` differ.

On Workers: nothing is shared between requests, so connect per request. Work after the answer goes in `ctx.waitUntil`, and is
lost if it fails, so what matters is a job. There are no Node APIs unless `nodejs_compat` has them.
