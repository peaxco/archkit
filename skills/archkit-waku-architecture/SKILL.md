---
name: archkit-waku-architecture
description: How code is structured in Waku apps that use archkit, where one app holds pages, server functions, API routes and browser code. Covers domains, pages, static and dynamic rendering, server functions, routes, actions, models, calls to other services, caching, sign-in, forms and tests. Use it before writing, moving, planning or reviewing code in a project whose archkit.json says "kind": "waku", even for a small change such as one page, one form or one bug fix. Also use it to start a new website or full-stack React app with server rendering on Cloudflare with this architecture.
---

# Architecture of a Waku app

One app runs in two places. Scripts check which code may be where, so you don't need to remember every rule. Your part is
what they can't see: who may do what, what may be kept in a cache, good names, and what a person sees when something fails.

## How to work

1. **Look first.** Read `archkit.json`, `src/router.ts` and the domain you are about to change. `yarn fallow guard <files>`
   says which zones the files you will touch may import. In a project without `archkit.json`, ask before applying this
   structure. For a new project: `npx -y -p @peax/archkit archkit init --waku`, with `--database` when the app keeps data
   of its own (ask if the request doesn't say). Why npx, and what to run after an upgrade:
   `${CLAUDE_PLUGIN_ROOT}/rules/tooling.md`.
2. **Decide the shape before the code:** which domain owns it, who may see or do it, where its data comes from (this app's
   database or another service), and what a visitor sees when that fails. If the request doesn't say who may do it, ask: a
   wrong guess is a security hole.
3. **New domain?** Make `src/domains/<name>/` yourself, named in singular camelCase (`user`, `orderItem`). If another domain
   exists, follow its shape. On a website, a part of the site may be a domain too, such as `landing`.
4. **Write it,** from the inside out: schema → model or upstream → action → server function or route → feature → page, with
   its tests. Then add the page to `src/router.ts`, and the routes to `src/app/mountRoutes.ts`.
5. **Run `yarn archkit verify --fast`** after each piece, and **`yarn archkit verify`** before you say it's done. Fix the
   code, never the check.
6. **Report** what was checked, and which checks were skipped.

## A domain

```
src/domains/draft/
  index.ts          types of the domain, nothing else
  constants.ts      draftError and other fixed values
  pages/            what has an address: DraftPage/, each with index.ts and __tests__; index.ts lists them for the router
  serverFunctions/  what the browser may ask for: changeDraftFunction/index.ts, each with __tests__
  routes/           addresses under /api for programs and downloads, with Hono; index.ts joins them into draftRoutes
  actions/          what the system can do: changeDraft; index.ts exports what other domains use
  models/           tables and queries: draftTable, findDraft
  upstream/         one function per request to another service: fetchPlans
  features/         what a person can do on a page: ChangeDraft/; index.ts exports what other domains use
  components/       pieces that only get props
  hooks/  state/    for the browser, as in a React app
  api/              requests from the browser to other services
  schemas/          Zod schemas; index.ts lists those that other domains use
  utils/  types/    pure functions, and types that only this domain sees
```

Make only the folders you need. No others are allowed, here or in `src/`.

| Folder            | Runs in    | May use                                                  |
| ----------------- | ---------- | -------------------------------------------------------- |
| `pages`           | the server | `features`, `components`, `actions`, `upstream`          |
| `serverFunctions` | the server | `actions`, `upstream`                                    |
| `routes`          | the server | `actions`, `upstream`                                    |
| `actions`         | the server | `models`, `upstream`                                     |
| `features`        | both       | `components`, `hooks`, `state`, `api`, `serverFunctions` |

A file with `'use client'` at the top, and everything it imports, is sent to the browser. It may import a server function,
which stays on the server, but nothing else that belongs there. A page doesn't start with it: put what needs the browser into a
feature.

Other domains use `actions/index.ts`, `features/index.ts` and `schemas/index.ts`. Pages and routes are for `src/router.ts`
and `src/app` only. See `${CLAUDE_PLUGIN_ROOT}/rules/boundaries.md`.

## Which one do I need?

| The need                                                       | Use                                                               |
| -------------------------------------------------------------- | ----------------------------------------------------------------- |
| Show data on a page                                            | The page, on the server. No `useEffect`, no request of its own    |
| A visitor changes something                                    | A server function, called by a feature                            |
| Another program calls, a webhook, a file to download           | A route                                                           |
| Data that changes while the page is open, from another service | `api/`, `hooks/` and TanStack Query, which you add to the project |
| A rule that a page, a server function and a route share        | An action                                                         |

## Pages

- **Static or dynamic** is said in `src/router.ts`. `render: 'static'` is made once, by the build, and is the same for everybody.
  A page that uses `requestScope()` is dynamic, and the build fails when it isn't.
- A page gets `params` from the address. They are whatever a visitor typed: read them with a schema, and call `notFound()`
  when they are wrong.
- `notFound()` and `redirect()` don't end the function: `return null` after them.
- A page has no rules about the business. It asks an action, and shows each answer. An error that nobody catches becomes a
  blank "Internal Server Error", so catch what a visitor should hear about, such as a service that is down.
- What a page gives to a feature is sent to the browser, all of it. Pass the fields it shows, not the whole object.

## Server functions

Each one is an address on the internet that anybody can call with anything, whatever the page shows. So each has the same shape:

```ts
'use server'

export async function changeDraftFunction(input: z.input<typeof changeDraftSchema>): Promise<Answer<Draft>> {
	const change = changeDraftSchema.parse(input)
	return answer(async ({ caller, services, refresh }) => {
		const draft = await changeDraft(await caller(), services, change)
		refresh()
		return draft
	})
}
```

- **Read the arguments with a schema first.** The type beside them checks nothing.
- **Write the function out in its `index.ts`.** One that is wrapped, renamed or exported from another file is refused, because nobody
  sees there what it checks.
- **Who is calling comes from the request,** never from an argument. Whether they may is decided in the action.
- **`answer()` turns a known error into its code.** The browser learns nothing of an error that is thrown. The feature shows a
  sentence for each code, and a general one for codes it doesn't know.
- **The call itself can fail too:** the visitor is offline, or the schema refused the input. The feature catches that and shows the
  general sentence, as `ChangeDraft` in the example does. Otherwise nothing happens on the page.
- **`refresh()` after a change** renders the page again in the same answer. Don't copy the new data into `useState`.
- What it returns is public. Return what the feature shows.

## Read when you need it

| Question                                                                 | File                                                                            |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| The request, sign-in, cookies, routes, logging, running it               | `${CLAUDE_PLUGIN_ROOT}/skills/archkit-waku-architecture/references/request.md`  |
| Other services: timeouts, caching, whose data is it                      | `${CLAUDE_PLUGIN_ROOT}/skills/archkit-waku-architecture/references/upstream.md` |
| Testing pages, server functions, features and routes                     | `${CLAUDE_PLUGIN_ROOT}/skills/archkit-waku-architecture/references/testing.md`  |
| Actions, permissions, tables, transactions, lists, jobs: as in a backend | `${CLAUDE_PLUGIN_ROOT}/examples/backend/src/domains/`                           |
| Unions, booleans, `notReachable`, where a type goes                      | `${CLAUDE_PLUGIN_ROOT}/rules/types.md`                                          |
| Using another domain, new domain or not, names                           | `${CLAUDE_PLUGIN_ROOT}/rules/boundaries.md`                                     |
| Error codes                                                              | `${CLAUDE_PLUGIN_ROOT}/rules/errors.md`                                         |
| Outside data, environment                                                | `${CLAUDE_PLUGIN_ROOT}/rules/validation.md`                                     |
| What to test, which kind, where                                          | `${CLAUDE_PLUGIN_ROOT}/rules/tests.md`                                          |
| Commands, asking fallow, skipped checks, suppressions, generated files   | `${CLAUDE_PLUGIN_ROOT}/rules/tooling.md`                                        |

A complete example that passes every check is in `${CLAUDE_PLUGIN_ROOT}/examples/waku/src/domains/`. `draft` has a page, a form
with a server function, a download and permissions. `plan` reads from another service and keeps the answer. `session` knows
who is signed in. Copy its style.

## Reviewing a change

Use the `archkit-code-review` skill. It runs the checks and fallow's review commands first, then reads the diff with this
skill and the list below.

## What no script will tell you

Go through these before you finish:

- Does each action that needs a permission check it first, and is it the right one? Hiding a button protects nothing.
- Is an answer kept in a cache that is only for one visitor, or only for people who may see it?
- Does a value outside a function remember something of a visitor? The server shares it between all of them.
- Does a page or a server function hold a rule that belongs in an action?
- When this app and a service both know a rule, which one decides? Write it once, where the data is.
- Is more sent to the browser than it shows? An email or an internal ID in the props of a feature can be read there.
- Does a person see something useful when a service is down, when refused, and when there is nothing?
- Does `redirect()` ever get an address that a visitor sent? That is an open redirect.
- Can it be used with only a keyboard, and does each field have a label?
- Would each test fail if the behaviour broke?
