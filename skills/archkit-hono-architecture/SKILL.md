---
name: archkit-hono-architecture
description: How backend code is structured in projects with Hono, Drizzle and Zod that use archkit. Covers domains, routes, actions, models, permissions, transactions, errors, logging and tests. Use it before writing, moving, planning or reviewing backend code in a project with Hono and an archkit.json, even for a small change such as one endpoint, one query or one bug fix. Also use it to start a new Hono API, backend or server with this architecture.
---

# Backend architecture with Hono

Scripts check whatever a script can check, so you don't need to remember every rule. Your part is what they can't see:
good names, the right unions, who may do what, and tests that mean something.

## How to work

1. **Look first.** Read `archkit.json` and the domain you are about to change. `yarn fallow guard <files>` says
   which zones the files you will touch may import. In a project without `archkit.json`, ask
   before applying this structure. For a new project: `npx -y -p @peax/archkit archkit init --backend`, with
   `--runtime cloudflare` or `vercel` and `--database` when it stores data (ask if the request doesn't say). Why npx,
   and what to run after an upgrade: `${CLAUDE_PLUGIN_ROOT}/rules/tooling.md`.
2. **Decide the shape before the code:** which domain owns it, which states its data has, which errors can happen, and who
   may do it. If the request doesn't say who may do it, ask: a wrong guess is a security hole.
3. **New domain?** Make `src/domains/<name>/` yourself, named in singular camelCase (`user`, `orderItem`). If another
   domain exists, follow its shape. It needs at least a schema (with a property test when it holds a rule), an action, a route with its test,
   `routes/index.ts` joining the routes into `<name>Routes`, and `index.ts` with the domain's types; with a database, also
   its table and model. Mount `<name>Routes` in `src/app/mountRoutes.ts`.
4. **Write it,** from the inside out: schema → model → action → route, with its tests.
5. **Run `yarn archkit verify --fast`** after each piece, and **`yarn archkit verify`** before you say it's done. Fix the code,
   never the check.
6. **Report** what was checked, and which checks were skipped.

## A domain

```
src/domains/user/
  index.ts      types of the domain, nothing else
  constants.ts  userError and other fixed values
  routes/       one folder per endpoint, named after its export (getUserRoute/), each with __tests__;
                index.ts joins them into userRoutes; code that several routes share sits beside the folders
  actions/      what the system can do: disableUser, changeEmail; index.ts exports what other domains use
  models/       tables and queries: userTable, findUser, saveUser
  schemas/      Zod schemas; index.ts lists those that other domains use
  utils/        pure functions, without Hono; index.ts names what the other folders use
  types/        types that only this domain sees
```

Imports go one way: `routes → actions → models → schemas → constants`. Make only the folders you need.

One file per topic, and as few files as that takes: not one per constant, util or type. An action and a route each have their
own. A folder with an `index.ts` is imported through it. See `${CLAUDE_PLUGIN_ROOT}/rules/boundaries.md`.

| Folder    | Knows about                                      | Doesn't know about     |
| --------- | ------------------------------------------------ | ---------------------- |
| `routes`  | HTTP: parse the request, call one action, answer | Rules, queries         |
| `actions` | Rules, permission checks, transactions           | HTTP, SQL              |
| `models`  | Drizzle: one query per function                  | Who is asking, and why |

A route that has an `if` about the business is doing the work of an action.

## Actions

Every action has the same shape:

```ts
export async function changeEmail({ db }: Services, { id, email }: Input): Promise<User> {
	return db.transaction(async tx => {
		const user = await lockUser(tx, id)
		if (user === null) throw userError('USER_NOT_FOUND')
		// ...
	})
}
```

- **Reading before changing?** Do both in one transaction and lock the row (`.for('update')`). Otherwise two requests at
  the same time undo each other's work.
- **Return the domain's type,** not a database row: models parse rows with the domain's schema.
- Calling another domain's action inside a transaction passes `{ ...services, db: tx }`.

## Permissions

A new project has no sign-in and no permission code: one project uses an identity provider, another an auth library or a
gateway, a third has no callers to tell apart. Whatever the tool, when there are permissions they go in these places:

- **Who is calling** is found once, in a middleware in `createApp`, after `/health` and CORS and before `mountRoutes`.
  It verifies the token, cookie or key itself. Nothing unverified from the request becomes the caller. An unknown caller is
  `commonError('UNAUTHENTICATED')`, a 401. Add the caller to the request's logger by ID, never by email or name.
- **What they may do** is decided in the action, first, before anything is read. The action takes the caller as its first
  argument instead of reading it from the Hono context, so a job, a webhook or another action can't go around the check,
  and a test can choose the caller. A refusal is `commonError('FORBIDDEN')`, a 403. A rule that several actions share is
  a pure function in the domain's `utils/`, such as `mayManageUser(caller, userId)`.
- **Another action** gets the same caller passed on. A job or a webhook calls actions as a caller of its own, named after
  it, and proves itself its own way (a webhook by its signature).
- **Not in a route, a model or a util that queries.** A check there is skipped by every other way in.
- **A check outside the code,** such as a gateway or row-level security, is named in a comment where the action would
  check, so the next person doesn't add a second one or think there is none.
- **Each rule has a test** in which somebody who may not is refused.

`${CLAUDE_PLUGIN_ROOT}/examples/backend` has all of it: `src/app/requireCaller.ts`, the `Caller` type in
`src/types/caller.ts`, and `mayManageUser` used by the user's actions, with tests that refuse somebody else.

## Read when you need it

| Question                                                                                   | File                                                                              |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| Unions, booleans, `notReachable`, where a type goes                                        | `${CLAUDE_PLUGIN_ROOT}/rules/types.md`                                            |
| Using another domain, new domain or not, names                                             | `${CLAUDE_PLUGIN_ROOT}/rules/boundaries.md`                                       |
| Working in a library, or sharing code between apps                                         | `${CLAUDE_PLUGIN_ROOT}/rules/libraries.md`                                        |
| Error codes and HTTP statuses                                                              | `${CLAUDE_PLUGIN_ROOT}/rules/errors.md`                                           |
| Outside data, shared contracts, environment                                                | `${CLAUDE_PLUGIN_ROOT}/rules/validation.md`                                       |
| What to test, which kind, where                                                            | `${CLAUDE_PLUGIN_ROOT}/rules/tests.md`                                            |
| Commands, asking fallow, reviewing a change, skipped checks, suppressions, generated files | `${CLAUDE_PLUGIN_ROOT}/rules/tooling.md`                                          |
| Tables, migrations, transactions, jobs, side effects                                       | `${CLAUDE_PLUGIN_ROOT}/skills/archkit-hono-architecture/references/database.md`   |
| Signing in, requests, logging, following a request, runtimes, no database                  | `${CLAUDE_PLUGIN_ROOT}/skills/archkit-hono-architecture/references/app.md`        |
| An endpoint that returns a list: paging, limits, order                                     | `${CLAUDE_PLUGIN_ROOT}/skills/archkit-hono-architecture/references/lists.md`      |
| Running the jobs of the outbox on Node, Workers or Vercel                                  | `${CLAUDE_PLUGIN_ROOT}/skills/archkit-hono-architecture/references/jobs.md`       |
| On Cloudflare: queues, the same code as two Workers, Hyperdrive                            | `${CLAUDE_PLUGIN_ROOT}/skills/archkit-hono-architecture/references/cloudflare.md` |

A complete example that passes every check is in `${CLAUDE_PLUGIN_ROOT}/examples/backend/src/domains/`. `user` has three
endpoints and states, `session` is used by `user`, and `job` is the outbox. Copy its style.

## Reviewing a change

Use the `archkit-code-review` skill. It runs the checks and fallow's review commands first, then reads the diff with this
skill and the list below.

## What no script will tell you

Go through these before you finish:

- Could any boolean or optional field you added be a union?
- Is each topic in one file, and did you split only where the business does? Is something now written twice?
- If the project has permissions: does each action that needs one check it first, and is it the right one? The script only
  finds a check in changed code that no test sees refuse, not one that is missing.
- Is an email or an outside call made inside a transaction? It can't be rolled back: see `database.md`. The script finds `fetch`
  and your own clients around it, but not a package that sends something, a Cloudflare binding or queue, or a call two steps away.
- Did a schema read all data from outside? The script finds the usual ways around it, not every one.
- Does each error code say what happened, in the caller's words?
- Would each test fail if the behaviour broke?
- Is there a name that only makes sense to somebody who knows the code?
