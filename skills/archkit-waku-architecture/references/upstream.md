# Other services

A website often shows what another service knows: an API of your own, or somebody else's. `src/lib/upstream` is the only place
that sends such a request, and the domain's `upstream/` folder says which.

```ts
/** Every visitor sees the same plans, so they may be kept. A new price shows up after five minutes. */
export function fetchPlans({ billing }: Services): Promise<readonly Plan[]> {
	return billing.read('plans', z.array(planSchema), { cacheSeconds: 300 })
}
```

- **One client for each service,** made with `createUpstream(settings.BILLING_URL)` in `src/app/createServices.ts`.
- **The schema has only the fields this app uses.** The service may then add fields without breaking anything.
- **A value in a path goes through `encodeURIComponent`:** ``read(`users/${encodeURIComponent(name)}`, …)``. Otherwise a visitor
  chooses the address, and gets this app's headers sent there. A path that leads out of the service's address is an error.
- **An answer without a body is `undefined`,** as after many a `DELETE`. Its schema is `z.undefined()`.
- **`read` or `send`.** `send` is for what changes something. Neither tries again by itself: repeat a request only when doing it
  twice does no harm.
- **Failures are codes:** `NOT_FOUND`, `UPSTREAM_UNAVAILABLE` (no answer within five seconds) and `UPSTREAM_FAILED` (an error, or
  an answer of the wrong shape). When the service's refusals mean something to a visitor, extend `createUpstream` to read its
  code, and give it a name of your own.

## What may be kept

`cacheSeconds` keeps an answer for all visitors, in Cloudflare's data center near them. So it can't be combined with `headers`,
which say who is asking. The types refuse that, but not a person's ID in the path: `read('users/42', …, { cacheSeconds: 60 })`
keeps personal data, and gives it to whoever asks next, also after they lost access.

| The answer is                    | Do                                                           |
| -------------------------------- | ------------------------------------------------------------ |
| The same for everybody           | `cacheSeconds`, with how old it may get as a comment         |
| For one visitor, or some         | `headers`, and no cache                                      |
| Different by language or country | Put that in the path or query, so that each has its own copy |

A static page can't read from a service at all: the build makes it, without a request. Kept answers can't be removed early
everywhere, so when a change must show at once, don't keep the answer. One that a new version of the schema refuses is loaded
again.

## Who decides

When a service owns the data, it owns the rules: who may do it, and in which state. This app sends the visitor's own token
along and shows the refusal. A second copy of the rule here goes stale. What this app checks itself is the shape of the input, so
that a visitor hears about a typo without waiting.

Send on only the headers you name, never all that the browser sent: its cookies are for this app.
