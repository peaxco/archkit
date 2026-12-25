# The request, sign-in and routes

## requestScope()

`src/app/withRequestScope.ts` makes one scope for each request. Pages, server functions and routes read it with
`requestScope()` from `@/lib/request/index.ts`:

| Field                         | What it is for                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------ |
| `services`                    | What actions need: `log`, `db`, clients of other services. Pass it on, don't pick it apart |
| `cookie(name)`, `headers`     | What the browser sent, unchecked. A cookie set in this request is there already            |
| `setCookie(name, value, {…})` | In a server function. `HttpOnly`, `Secure` and `SameSite=Lax` are the defaults             |
| `refresh()`                   | In a server function: renders the page again                                               |
| `redirect(to)`, `notFound()`  | Neither ends the function: return after it                                                 |

Only `src/app` and the entry files import from `waku` and `waku/router/server`. Everything else uses the scope, so a test can
give it another one. Actions, models and `upstream/` don't read the scope: they get `services`, and the caller, as arguments. A
job or another action can then call them too.

A new client goes into `Services` in `src/types/services.ts`, and `src/app/createServices.ts` makes it.

## Who is signed in

A new project has no sign-in: one uses an identity provider, another a library, a third has no visitors to tell apart. When there
is one:

- **The scope gets a `caller()`,** made in `withRequestScope.ts` by a function in `src/app` that verifies the cookie or token
  itself. It throws `commonError('UNAUTHENTICATED')` for anybody it doesn't know. It is a function, so that a page for everybody
  doesn't ask the database who is reading.
- **The action takes the caller as its first argument** and checks what they may do, before anything else. A refusal is
  `commonError('FORBIDDEN')`, or the domain's "not found" when nobody should learn that the thing exists.
- **A domain can't ask another domain's session itself:** pages, server functions and routes take the caller from the scope.
- **Each rule has a test** in which somebody who may not is refused, by the server function or the action and not only by the page.

`${CLAUDE_PLUGIN_ROOT}/examples/waku` has all of it: `src/app/requireCaller.ts`, `caller` in `src/lib/request/scope.ts`, and
the actions of `draft`.

Waku refuses a server function that another website calls, and `createApi.ts` refuses its forms. A route that changes something
and takes JSON should check where it came from, or not rely on a cookie alone.

## Routes

`src/app/createApi.ts` serves the routes under `/api`, with Hono 4, the version Waku brings. They are written as in a backend:
validate, call one action, answer. `${CLAUDE_PLUGIN_ROOT}/rules/validation.md` says how to read a request. Don't make a route
for this app's own pages: a page calls the action itself, and a feature calls a server function.

## Logging

`services.log` knows the request's ID, which the answer has in `X-Request-Id`. Log IDs, never an email, a name or a cookie. Waku
writes an error that a page doesn't catch to the console itself, with the query's values when the database refused it. So catch
what you expect, and read what a visitor typed with a schema before it gets to a query.

## Running it

- `yarn dev` runs it with changes as you type, and reads `.dev.vars`: copy `.env.example` to it. `yarn preview` runs the built app
  as Cloudflare would.
- `src/env.ts` is parsed at the first request, because a Worker has no startup of its own.
- A value that the browser may know is named `WAKU_PUBLIC_…`, and `envSchema` in `src/publicEnv.ts` reads it from
  `import.meta.env`, never `src/env.ts`. The build writes it into the code, so it isn't read from `.dev.vars`: put it in `.env`
  on your machine, and in the environment of `waku build` where you deploy from. List it in `.env.example`, and give it a value
  for the tests in `.env.test`.
- The build makes the static pages, so they need no database and no other service. Load a module that only exists on Cloudflare
  with `await import()`, as `createServices.ts` does.
